/* =====================================================================
   PRS · Customers Base · Rental list (customers/rental-list.js, v140)     #/rental-list
   ---------------------------------------------------------------------
   Caryaati report "Rental Contracts" (All Contracts): who has which car, since when and until when. Import it, filter
   (long-term, ends soon, overdue, companies, ...), tick the customers and go on to Offers & greetings, which keeps
   working exactly as before. E-mail and WhatsApp number come from the Customers Base (matched by the Caryaati customer ID).
   The contracts are the ones of the rental check (cu.ext_contracts); the extra columns are in cu.ext_details (SQL_103).
   "Remarks" is left out on purpose: payment card numbers have been typed into it. It never leaves this computer.
   When a car was exchanged, "Exchange Vehicle" is the car the customer has now.
   ===================================================================== */
(function (global) {
'use strict';
if (!global.CuOutreach || !global.CuOutreach.kit) return;
const { U, API, $, $$, icon, Toast, Modal, DataTable } = global.PCR, K = global.CuOutreach.kit, M = global.PCRCustomers, S = M.S, esc = U.esc, DAY = 864e5;
const nrm = x => String(x == null ? '' : x).toLowerCase().replace(/[^a-z]/g, ''), num = v => String(v == null ? '' : v).replace(/[^\d.-]/g, '');

/* ---------- the report ---------- */
/** rows of the table → contracts, or null when it is another file */
function parse(tb) {
  const hi = tb.slice(0, 12).findIndex(r => { const h = (r || []).map(nrm); return h.includes('contractno') && h.includes('customername') && h.includes('status') && h.includes('dropoffdatetime'); }); if (hi < 0) return null;
  const h = tb[hi].map(nrm), at = n => h.indexOf(n), I = {}; Object.entries({ no: 'contractno', cid: 'customerid', name: 'customername', ctype: 'customertype', type: 'rentalperiod', res: 'residentvisitor', company: 'companyname', mobile: 'mobileno', nat: 'nationality', v1: 'vehicle', p1: 'vehicleplateno', v2: 'exchangevehicle', p2: 'exchangeplateno',
    from: 'departuredatetime', to: 'dropoffdatetime', closed: 'closingdatetime', days: 'days', rate: 'dailyrate', status: 'status', deposit: 'deposit', waiver: 'depositwaiver', value: 'contractvalue', paid: 'paidamount', balance: 'balance' }).forEach(([k, n]) => { I[k] = at(n); });
  const by = new Map(); tb.slice(hi + 1).forEach(r => { const g = k => (I[k] >= 0 && r[I[k]] != null ? String(r[I[k]]).trim().replace(/\s+/g, ' ') : ''), no = g('no').replace(/\D/g, ''); if (!no) return; const ex = !!g('p2');
    by.set(no, { no, cid: g('cid').replace(/\D/g, ''), name: g('name'), ctype: g('ctype'), type: g('type'), res: g('res'), company: g('company'), mobile: g('mobile'), nat: g('nat'), vehicle: ex ? g('v2') || g('v1') : g('v1'), plate: ex ? g('p2') : g('p1'), vehicle1: g('v1'), plate1: g('p1'), exchanged: ex,
      from: K.cdt(g('from')), to: K.cdt(g('to')), closed: K.cdt(g('closed')), days: g('days').replace(/[^\d]/g, ''), rate: num(g('rate')), status: g('status'), deposit: num(g('deposit')), waiver: g('waiver'), value: num(g('value')), paid: num(g('paid')), balance: num(g('balance')) }); });
  return [...by.values()];
}
const asOf = n => { const m = /(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/.exec(n || ''); return m && +m[2] <= 12 && +m[3] <= 31 && `${m[1]}-${m[2]}-${m[3]}` <= U.todayISO() ? `${m[1]}-${m[2]}-${m[3]}` : U.todayISO(); };
async function importRows(rows, name, say) {
  const bad = rows.filter(r => !r.from || !r.to).length; if (!rows.length) throw new Error('No contract was found in this file.'); if (bad > rows.length / 5) throw new Error('The dates of this file could not be read. Please send the file as it comes from Caryaati.');
  const open = rows.filter(r => /^open/i.test(r.status)).length, day = asOf(name);
  if (!(await Modal.confirm(`Import ${U.int(rows.length)} contracts?`, `${U.int(open)} open, ${U.int(rows.length - open)} closed or cancelled. Data of ${K.fmtD(day)}. Return dates and cars in PRS are brought up to date; customers, e-mails and numbers are not changed. The column "Remarks" is not taken over.`, 'Import'))) return null;
  let id = null; const n = { new: 0, changed: 0, older: 0 }, B = 300;
  for (let i = 0; i < rows.length; i += B) { say(`Importing… ${U.int(Math.min(rows.length, i + B))} of ${U.int(rows.length)}`); const r = await API.call('cu_rent_import', { p_import: id, p_file: name, p_as_of: day, p_rows: rows.slice(i, i + B), p_finish: i + B >= rows.length }); id = r.import_id; n.new += r.new; n.changed += r.changed; n.older += r.older; }
  K.O.statsAt = 0; R.at = 0; Toast.ok(`${U.int(rows.length)} contracts imported`, `${U.int(n.new)} new · ${U.int(n.changed)} changed${n.older ? ` · ${U.int(n.older)} left out, PRS has newer data` : ''}`); return n;
}

/* ---------- data ---------- */
const R = { at: 0, rows: [], imp: null, byC: new Map(), p: null };
async function load(force) {
  if (!force && R.at && Date.now() - R.at < 120000) return R; if (R.p) return R.p;
  R.p = API.call('cu_rent_list').then(d => { const now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    R.imp = d.import; R.check = d.check; R.byC = new Map();
    R.rows = d.rows.map(r => { const to = r.to && new Date(r.to), from = r.from && new Date(r.from), c = r.cid && S.byId.get(r.cid); r.open = r.status === 'Open'; r.c = c || null; r.left = to ? Math.round((new Date(to.getFullYear(), to.getMonth(), to.getDate()) - t0) / DAY) : null; r.over = r.open && to && to < now;
      r.run = from ? Math.max(0, Math.round(((r.open && r.over ? now : to || now) - from) / DAY)) : 0; r.age = from ? Math.floor((now - from) / DAY) : null; r.car = r.plate && r.vehicle ? r.vehicle.replace(new RegExp('\\s*' + r.plate.replace(/[^\w]/g, '\\$&') + '$', 'i'), '') : r.vehicle || '';
      r.search = [r.no, r.name, r.mobile, r.plate, r.vehicle, r.company, c && c.search].filter(Boolean).join(' ').toLowerCase(); if (r.open && c) { if (!R.byC.has(c.id)) R.byC.set(c.id, []); R.byC.get(c.id).push(r); } return r; });
    R.at = Date.now(); return R; }).finally(() => { R.p = null; });
  return R.p;
}
const mailOk = r => !!r.c && K.hasMail(r.c);

/* ---------- filters ---------- */
const F0 = { p: 'open', st: 'open', cur: 'last', type: '', run: '', total: '', ret: '', d1: '', d2: '', ctype: '', res: '', nat: '', car: '', r1: '', r2: '', bal: '', gift: '', contact: '', msg: '', link: '' };
const PRE = [['open', 'Open now', {}], ['two', 'Ends today or tomorrow', { ret: '1' }], ['week', 'Ends within 7 days', { ret: '7' }], ['over', 'Overdue', { ret: 'over' }], ['long', 'Long-term · 90 days or more', { run: '90' }], ['year', '1 year or more', { run: '365' }],
  ['fresh', 'Started in the last 7 days', { ret: 'new' }], ['back', 'Returned in the last 30 days', { st: 'closed', ret: 'back30' }], ['comp', 'Companies', { ctype: 'Corporate' }]];
function test(r, f) {
  if (f.st === 'open' && !r.open) return false; if (f.st === 'closed' && r.open) return false; if (f.cur === 'last' && !r.cur) return false;
  if (f.type && String(r.type || '').toLowerCase() !== f.type) return false; if (f.run && r.run < +f.run) return false; if (f.total && !((r.total || r.run) >= +f.total)) return false;
  if (f.ret === 'over' && !r.over) return false; if (f.ret === 'new' && !(r.age != null && r.age >= 0 && r.age <= 7)) return false; if (f.ret === 'back30' && !(!r.open && r.left != null && r.left <= 0 && r.left >= -30)) return false; if (/^\d+$/.test(f.ret) && !(r.left != null && !r.over && r.left >= 0 && r.left <= +f.ret)) return false;
  const t = String(r.to || '').slice(0, 10); if (f.d1 && !(t && t >= f.d1)) return false; if (f.d2 && !(t && t <= f.d2)) return false;
  if (f.ctype && r.ctype !== f.ctype) return false; if (f.res && r.res !== f.res) return false; if (f.nat && r.nat !== f.nat) return false; if (f.car && r.model !== f.car) return false;
  if (f.r1 !== '' && !(r.rate != null && r.rate >= +f.r1)) return false; if (f.r2 !== '' && !(r.rate != null && r.rate <= +f.r2)) return false; if (f.bal === 'owes' && !(r.balance > 1)) return false; if (f.bal === 'paid' && !(r.balance != null && r.balance <= 1)) return false;
  if (f.gift === 'no' && r.gift) return false; if (f.gift && f.gift !== 'no' && r.gift !== f.gift) return false;
  if (f.contact === 'email' && !mailOk(r)) return false; if (f.contact === 'whatsapp' && !(r.c && K.waOf(r.c))) return false; if (f.contact === 'none' && (mailOk(r) || (r.c && K.waOf(r.c)))) return false;
  if (f.msg === 'never' && r.msg_at) return false; if (/^\d+$/.test(f.msg) && r.msg_at && (Date.now() - new Date(r.msg_at)) / DAY < +f.msg) return false;
  if (f.link === 'yes' && !r.c) return false; if (f.link === 'no' && r.c) return false; return true;
}

/* ---------- the page ---------- */
const GT = { sent: ['t-sky', 'free day offered'], requested: ['t-amber', 'free day requested'], confirmed: ['t-green', 'free day confirmed'], declined: ['t-slate', 'free day declined'] };
async function view(el) {
  el.innerHTML = '<div class="skeleton" style="height:180px"></div>'; const f = S.filters.rl = Object.assign({}, F0, S.filters.rl || {}), sel = S.filters.rlSel = S.filters.rlSel || new Set();
  try { await Promise.all([load(), K.loadStats()]); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${/could not find|does not exist|schema cache/i.test(e.message) ? 'Run <b>migrations/SQL_103.sql</b> in Supabase first.' : esc(e.message)}</span></div>`); return; }
  R.rows.forEach(r => { r.model = r.car.replace(/\s+20\d\d$/, '').trim(); }); [...sel].forEach(k => { if (!R.rows.some(r => String(r.no) === k)) sel.delete(k); });
  const uniq = k => [...new Set(R.rows.map(r => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b)), S1 = (k, label, opts) => `<label>${label}<select class="select input-sm" data-f="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(f[k]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const i = R.imp, old = i && (Date.now() - new Date(i.as_of || i.created_at)) / DAY > 3;
  el.innerHTML = PCRAed.mark(`${M.canC('import') ? `<div class="card"><div class="card-body co-imp"><label class="dropzone co-drop" id="rlDrop"><input type="file" accept=".xls,.xlsx,.csv,.txt" hidden><b>${icon('upload')}Import the Caryaati report "Rental Contracts"</b><small>All Contracts, Excel. The report "Contract Details" can be chosen here too.</small></label><div id="coImpStat" class="muted">${i ? `Last report: data of <b>${K.fmtD(i.as_of || i.created_at)}</b>, ${U.int(i.rows)} contracts, by ${esc(i.created_by || '')}${old ? '. <b>Import a new one before you send e-mails with return dates.</b>' : ''}` : 'Not imported yet. The list below shows the open contracts of the rental check.'}</div></div></div>` : ''}
    <div class="filter-chips mt" id="rlPre"></div>
    <details class="card mt co-rlf" ${f.more ? 'open' : ''}><summary>${icon('filter')}More filters <em class="chip sm t-violet" id="rlN" hidden></em></summary><div class="card-body"><div class="co-aud">
      ${S1('st', 'Contract', [['open', 'Open'], ['closed', 'Closed'], ['', 'Open and closed']])}${S1('type', 'Rental type', [['', 'Any'], ['monthly', 'Monthly'], ['weekly', 'Weekly'], ['daily', 'Daily']])}
      ${S1('run', 'This rental, in days', [['', 'Any'], ['30', '30 or more'], ['60', '60 or more'], ['90', '90 or more'], ['180', '180 or more'], ['365', '365 or more']])}${S1('total', 'All rentals together', [['', 'Any'], ['30', '30 days or more'], ['90', '90 days or more'], ['180', '180 days or more'], ['365', '1 year or more'], ['730', '2 years or more']])}
      ${S1('ret', 'Return', [['', 'Any'], ['over', 'Overdue'], ['0', 'Today'], ['1', 'Today or tomorrow'], ['3', 'Within 3 days'], ['7', 'Within 7 days'], ['14', 'Within 14 days'], ['30', 'Within 30 days'], ['new', 'Rental started in the last 7 days'], ['back30', 'Returned in the last 30 days']])}
      <label>Return from<input class="input input-sm" type="date" data-f="d1" value="${esc(f.d1)}"></label><label>Return until<input class="input input-sm" type="date" data-f="d2" value="${esc(f.d2)}"></label>
      ${S1('car', 'Car', [['', 'Any'], ...uniq('model').map(x => [x, x])])}${S1('ctype', 'Customer', [['', 'Any'], ['Individual', 'Individual'], ['Corporate', 'Company']])}${S1('res', 'Resident or visitor', [['', 'Any'], ['Resident', 'Resident'], ['Visitor', 'Visitor']])}${S1('nat', 'Nationality', [['', 'Any'], ...uniq('nat').map(x => [x, x])])}
      <label>Daily rate from<input class="input input-sm" type="number" min="0" data-f="r1" value="${esc(f.r1)}" placeholder="AED"></label><label>Daily rate until<input class="input input-sm" type="number" min="0" data-f="r2" value="${esc(f.r2)}" placeholder="AED"></label>
      ${S1('bal', 'Balance', [['', 'Any'], ['paid', 'Nothing open'], ['owes', 'Balance open']])}${S1('contact', 'Contact', [['', 'Any'], ['email', 'Has e-mail'], ['whatsapp', 'Has WhatsApp'], ['none', 'Neither']])}
      ${S1('msg', 'Last message from us', [['', 'Any'], ['never', 'Never'], ['3', 'Not in the last 3 days'], ['7', 'Not in the last 7 days'], ['14', 'Not in the last 14 days'], ['30', 'Not in the last 30 days']])}${S1('gift', 'Free rental day', [['', 'Any'], ['no', 'Not offered yet'], ['sent', 'Offered'], ['requested', 'Requested'], ['confirmed', 'Confirmed']])}
      ${S1('link', 'Customers Base', [['', 'Any'], ['yes', 'Customer found'], ['no', 'Customer not found']])}${S1('cur', 'Report', [['last', 'Only the last report'], ['', 'Also older open contracts']])}
      </div><button class="btn btn-sm mt" id="rlClear">Clear filters</button></div></details>
    <div class="co-rlbar mt"><b id="rlC"></b><span class="spacer"></span><button class="btn btn-sm" id="rlAll"></button><button class="btn btn-sm ghost" id="rlNone">Clear selection</button>${K.canEdit() ? `<button class="btn btn-sm" data-go="extend">${icon('refresh')}Ask to extend</button><button class="btn btn-sm" data-go="gift">${icon('tag')}Offer a free day</button><button class="btn btn-sm btn-primary" data-go="any">${icon('send')}Write an e-mail</button>` : ''}</div>
    <div id="rlT" class="mt"></div>`);
  const dd = r => (r.left == null ? '' : r.over ? `<span class="chip sm t-rose">${r.left === 0 ? 'overdue today' : `${-r.left} day${r.left === -1 ? '' : 's'} overdue`}</span>` : !r.open ? '' : r.left === 0 ? '<span class="chip sm t-amber">today</span>' : r.left <= 7 ? `<span class="chip sm t-amber">${r.left === 1 ? 'tomorrow' : r.left + ' days left'}</span>` : `<span class="chip sm t-slate">${r.left} days left</span>`);
  const t = new DataTable($('#rlT', el), { title: 'Rental list', exportName: 'rental_list', rowKey: r => r.no, pageSize: 50, selectable: true, sort: { key: 'to', dir: 'asc' }, columns: [
    { key: 'name', label: 'Customer', get: r => r.name, html: r => `${r.c ? `<a class="cu-link" href="#/customer/${r.c.id}"><b>${esc(r.name)}</b></a>` : `<b>${esc(r.name)}</b>`}<small class="co-sub">${r.c ? (mailOk(r) ? esc(r.c.email) : '<span class="ct-wrongtxt">no e-mail</span>') : '<span class="ct-wrongtxt">not in the Customers Base</span>'}${r.company ? ' · ' + esc(r.company) : ''}</small>` },
    { key: 'car', label: 'Car now', get: r => `${r.car} ${r.plate || ''}`, html: r => `<b class="mono">${esc(r.plate || '')}</b><small class="co-sub">${esc(r.car)}${r.old_car ? `<br>before: ${esc(r.old_car)}` : ''}</small>` },
    { key: 'no', label: 'Contract', get: r => r.no, html: r => `<span class="mono">${r.no}</span><small class="co-sub">${esc(r.type || '')}${r.open ? '' : ' · ' + esc(String(r.status || '').toLowerCase())}${r.cur ? '' : ' · older report'}</small>` },
    { key: 'to', label: 'Rental period', get: r => r.to || '', html: r => `<small>${K.fmtD(r.from)} → <b>${K.fmtD(r.to)}</b> ${esc(String(r.to || '').slice(11, 16))}</small><small class="co-sub">${dd(r)}</small>` },
    { key: 'run', label: 'Days', get: r => r.run, html: r => `<b>${U.int(r.run)}</b><small class="co-sub">${r.total ? `${U.int(r.total)} in ${r.n} rental${r.n === 1 ? '' : 's'}` : ''}</small>` },
    { key: 'rate', label: 'Rate · balance', get: r => r.rate, html: r => (r.rate == null ? '' : `<span class="nowrap">${PCRAed.amt(U.money(r.rate))}</span><small class="co-sub">${r.balance > 1 ? `<span class="ct-wrongtxt">AED ${U.money(r.balance)} open</span>` : 'nothing open'}</small>`) },
    { key: 'msg_at', label: 'Last message', get: r => r.msg_at || '', html: r => `<small>${r.msg_at ? K.ago(r.msg_at) : '<span class="muted">none</span>'}</small>${r.gift ? `<small class="co-sub"><span class="chip sm ${GT[r.gift][0]}">${GT[r.gift][1]}</span></small>` : ''}` },
    { key: 'act', label: '', sortable: false, get: () => '', html: r => (!K.canEdit() ? '' : r.c ? `<button class="btn btn-xs" data-one="${r.no}">${icon('send')}Message</button>` : `<button class="btn btn-xs ghost" data-lnk="${r.no}">Link</button>`) }
  ], emptyText: 'No contract matches these filters.' });
  const ids = () => { const m = new Map(); R.rows.forEach(r => { if (sel.has(String(r.no)) && r.c) m.set(r.c.id, r.c); }); return [...m.values()]; };
  const bar = () => { const cs = ids(), miss = R.rows.filter(r => sel.has(String(r.no)) && !r.c).length; $('#rlC', el).textContent = sel.size ? `${U.int(cs.length)} customer${cs.length === 1 ? '' : 's'} selected · ${U.int(cs.filter(K.hasMail).length)} with e-mail${miss ? ` · ${miss} not in the Customers Base` : ''}` : 'Tick the customers you want to write to'; $$('[data-go]', el).forEach(b => { b.disabled = !cs.length; }); $('#rlNone', el).hidden = !sel.size; };
  const paint = () => { const rows = R.rows.filter(r => test(r, f)); t.setRows(rows); t.sel = new Set([...sel]); t.render(); $('#rlAll', el).textContent = `Select all ${U.int(rows.length)}`; $('#rlAll', el).disabled = !rows.length;
    $('#rlPre', el).innerHTML = PCRAed.mark(PRE.map(([k, l, o]) => `<a class="fchip ${f.p === k ? 'active' : ''}" data-p="${k}">${l} <em>${U.int(R.rows.filter(r => test(r, Object.assign({}, F0, o))).length)}</em></a>`).join(''));
    const pre = PRE.find(x => x[0] === f.p), base = Object.assign({}, F0, pre ? pre[2] : {}), n = Object.keys(F0).filter(k => k !== 'p' && String(f[k]) !== String(base[k])).length, c = $('#rlN', el); c.hidden = !n; c.textContent = n + ' active'; bar(); };
  paint();
  $('.dt', el) && $('.dt', el).addEventListener('change', () => { t.rows.forEach(r => { const k = String(r.no); if (t.sel.has(k)) sel.add(k); else sel.delete(k); }); bar(); });
  $('.co-rlf', el).ontoggle = e => { f.more = e.target.open; };
  $$('[data-f]', el).forEach(x => { x.onchange = () => { f[x.dataset.f] = x.value; paint(); }; });
  const redo = o => { const more = f.more; S.filters.rl = Object.assign({}, F0, o, { more }); view(el); };
  $('#rlClear', el).onclick = () => redo({});
  $('#rlPre', el).onclick = e => { const a = e.target.closest('[data-p]'); if (a) redo(Object.assign({ p: a.dataset.p }, PRE.find(x => x[0] === a.dataset.p)[2])); };
  $('#rlAll', el).onclick = () => { t.view.forEach(r => sel.add(String(r.no))); t.sel = new Set(sel); t.render(); bar(); }; $('#rlNone', el).onclick = () => { sel.clear(); t.sel = new Set(); t.render(); bar(); };
  const dz = $('#rlDrop', el); if (dz) { const inp = $('input', dz); inp.onchange = () => inp.files[0] && take(inp.files[0], el); dz.ondragover = e => e.preventDefault(); dz.ondrop = e => { e.preventDefault(); if (e.dataTransfer.files[0]) take(e.dataTransfer.files[0], el); }; }
  el.onclick = e => { const g = e.target.closest('[data-go]'), o = e.target.closest('[data-one]'), l = e.target.closest('[data-lnk]'), row = x => R.rows.find(r => String(r.no) === x);
    if (o) { const r = row(o.dataset.one); return K.compose(r.c, { key: 'g:extend', rent: true, after: () => { R.at = 0; view(el); } }); }
    if (l) { const r = row(l.dataset.lnk); return K.linkDialog({ contract_no: r.no, customer_name: r.name, mobile: r.mobile, email: r.email, customer_id: null }, () => { R.at = 0; view(el); }); }
    if (g) { const how = g.dataset.go, C = S.filters.camp = Object.assign({}, S.filters.camp || {}, { pick: ids().map(c => c.id), fromList: true }); if (how === 'any') C.gift = false; if (how === 'gift') Object.assign(C, { type: 'g:newyear', gift: true }); if (how === 'extend') Object.assign(C, { type: 'g:extend', rent: true, gift: false }); location.hash = '#/campaigns'; } };
}
/** a chosen file: this report, or the Contract Details report of the rental check */
async function take(file, el, after) {
  const st = $('#coImpStat', el), say = x => { if (st) st.textContent = x; }, was = st ? st.innerHTML : '';
  try { say('Reading the file…'); const tb = await K.readTable(file), rows = parse(tb); if (!rows) return K.importFile(file, el, () => { R.at = 0; view(el); }, tb); const n = await importRows(rows, file.name, say); if (!n) { if (st) st.innerHTML = PCRAed.mark(was); return; } (after || view)(el); } catch (e) { if (st) st.innerHTML = PCRAed.mark(was); Toast.err('Import failed', e.message); }
}

/* ---------- "Your rental" in an e-mail ---------- */
const T12 = v => { const x = String(v || '').replace(' ', 'T'), h = +x.slice(11, 13); return x ? `${K.longD(x)}, ${h % 12 || 12}:${x.slice(14, 16)} ${h >= 12 ? 'PM' : 'AM'}` : ''; };
/** the same message with the car and the dates of this customer; without an open rental it stays as it is */
function withRent(msg, c) {
  const l = (c && R.byC.get(c.id)) || []; if (!l.length) return msg;
  const one = r => [['Car', [r.car, r.plate].filter(Boolean).join(' · ')], ['Contract', String(r.no)], ['Return date', T12(r.to)]];   // only the return date, not the rental period (owner, 31 Dec 2026)
  return Object.assign({}, msg, { rental: { title: l.length === 1 ? 'Your rental' : 'Your rentals', rows: (l.length === 1 ? one(l[0]) : l.slice(0, 8).map(r => [[r.car, r.plate].filter(Boolean).join(' · '), 'until ' + T12(r.to)])).filter(x => x[1]).map(x => x.map(esc)) } });
}
Object.assign(M.VIEW_META, { 'rental-list': ['Rental list', 'Customers by their present rental: long-term, ending soon, overdue. Choose them and write to them'] });
Object.assign(M.Views, { 'rental-list': view });
global.CuRentals = { parse, take, load, withRent, importRows };
})(window);
