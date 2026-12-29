/* =====================================================================
   PRS · Tools Box › NRM Contracts: the agreement page (tools/nrm/sheet.js, v132)
   ---------------------------------------------------------------------
   The working of the separate NRM tool, unchanged: choosing a driver and a vehicle, days ↔ dates, rate plan, amounts,
   expiry colours, vehicle replacement history, signature, contract number and the way a contract is kept (snapshot).
   New: no access key and no vehicle upload. The page has no data of its own: tools/nrm.js (PRS) gives it the drivers, the
   vehicles of the Vehicles Center and the number, and saves for it.  window.NRMSheet = what PRS may ask of this page.
   ===================================================================== */
(() => {
'use strict';
const $ = id => document.getElementById(id), q = (s, r = document) => [...r.querySelectorAll(s)];
const trim = v => String(v ?? '').trim(), num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100, fmt = n => num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const state = { drivers: [], vehicles: [], vehicleMap: new Map(), driverMap: new Map(), currentVehicle: null, manualRate: false, saved: false };
let on = {}, signatureLoad = Promise.resolve(false);           // on = what PRS does for this page: { signature, save, input, height, print }
const touched = () => { if (!state.saved && on.input) on.input(); };

/* ---------- drivers ---------- */
function setDrivers(items) { state.drivers = Array.isArray(items) ? items : []; state.driverMap = new Map(state.drivers.map(d => [String(d.id), d])); }
const driverOfForm = () => ({ id: $('name').dataset.driverId || null, name: trim($('name').value), gender: trim($('gender').value), nationality: trim($('nat').value), dob: trim($('dob').value),
  residence: (state.driverMap.get($('name').dataset.driverId) || {}).residence || '', mobile: trim($('phone').value), email: trim($('email').value), eid: trim($('eid').value), eidIssue: trim($('eidi').value),
  eidExpiry: trim($('eide').value), license: trim($('lic').value), licIssue: trim($('lici').value), licExpiry: trim($('lice').value), licPlace: trim($('licp').value), address: trim($('address').value) });
function fillDriver(d) {
  if (!d) return;
  $('name').value = d.name || ''; $('name').dataset.driverId = d.id || ''; $('name').dataset.driverName = d.name || '';
  $('email').value = d.email || ''; $('phone').value = d.mobile || ''; $('address').value = d.address || ''; $('gender').value = d.gender || ''; $('nat').value = d.nationality || ''; $('dob').value = d.dob || '';
  $('eid').value = d.eid || ''; $('eidi').value = d.eidIssue || ''; $('eide').value = d.eidExpiry || ''; $('lic').value = d.license || ''; $('lici').value = d.licIssue || ''; $('lice').value = d.licExpiry || ''; $('licp').value = d.licPlace || '';
  syncHirer(); updateSignature(); touched();
}
function syncHirer() {
  $('hname').value = $('name').value; $('signame').textContent = $('name').value; $('hmob').value = $('hwa').value = $('phone').value;
  $('hemail').value = $('email').value; $('haddr').value = $('address').value; autosize(); checkExp();
}

/* ---------- signature: the picture kept with the driver, its white border cut off ---------- */
let signTurn = 0;
function trimSignature(image) {
  const width = image.naturalWidth, height = image.naturalHeight; if (!width || !height) return null;
  const source = document.createElement('canvas'); source.width = width; source.height = height;
  const ctx = source.getContext('2d', { willReadFrequently: true }); if (!ctx) return null;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height).data; let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (pixels[i + 3] > 24 && (pixels[i] < 235 || pixels[i + 1] < 235 || pixels[i + 2] < 235)) { if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y; }
  }
  if (right < left || bottom < top) return null;
  const pad = Math.max(3, Math.round(Math.min(width, height) * 0.05));
  left = Math.max(0, left - pad); top = Math.max(0, top - pad); right = Math.min(width - 1, right + pad); bottom = Math.min(height - 1, bottom + pad);
  const w = right - left + 1, h = bottom - top + 1; if (w >= width * 0.96 && h >= height * 0.96) return null;
  const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(image, left, top, w, h, 0, 0, w, h);
  return out.toDataURL('image/png');
}
/** shows a signature (data address) or nothing; resolves when the picture is ready to print */
function showSignature(src, name) {
  const image = $('driverSignature'), turn = ++signTurn; image.hidden = true; image.alt = name ? `Signature of ${name}` : '';
  return Promise.resolve(src).then(data => new Promise(done => {
    if (turn !== signTurn) return done(false);
    if (!data) { image.removeAttribute('src'); return done(false); }
    const pic = new Image();
    pic.onload = () => { let cut = null; try { cut = trimSignature(pic); } catch (e) { /* the picture as it is */ }
      if (turn !== signTurn) return done(false);
      image.onload = () => { image.hidden = false; done(true); }; image.onerror = () => done(false); image.src = cut || data; };
    pic.onerror = () => done(false); pic.src = data;
  })).catch(() => false);
}
function updateSignature() {
  const d = $('name').dataset.driverId ? state.driverMap.get(String($('name').dataset.driverId)) : null;
  signatureLoad = showSignature(d && d.sign && on.signature ? on.signature(d) : null, d ? d.name : ''); return signatureLoad;
}

/* ---------- choosing from a list while typing ---------- */
function combo(input, getItems, pick) {
  const dd = document.createElement('div'); dd.className = 'dd'; input.closest('label').appendChild(dd); let items = [], act = -1;
  const render = () => { dd.replaceChildren();
    if (!items.length) { const em = document.createElement('div'); em.className = 'em'; em.textContent = 'No match – you can keep typing a new entry'; dd.appendChild(em); }
    else items.forEach((it, i) => { const row = document.createElement('div'); row.dataset.i = String(i); row.className = i === act ? 'a' : ''; const left = document.createElement('span'); left.textContent = it.main; const right = document.createElement('small'); right.textContent = it.sub || ''; row.append(left, right); dd.appendChild(row); });
    dd.classList.add('on'); };
  const show = () => { if (input.readOnly) return; items = getItems(input.value); act = items.length ? 0 : -1; render(); }, hide = () => dd.classList.remove('on'), mark = () => q('div[data-i]', dd).forEach((d, i) => d.classList.toggle('a', i === act));
  input.addEventListener('focus', () => { input.select(); show(); }); input.addEventListener('input', show);
  input.addEventListener('blur', () => setTimeout(() => { hide(); input.dispatchEvent(new Event('commit')); }, 130));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { act = e.key === 'ArrowDown' ? Math.min(items.length - 1, act + 1) : Math.max(0, act - 1); mark(); e.preventDefault(); const a = q('.a', dd)[0]; if (a) a.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { if (dd.classList.contains('on') && items[act]) { pick(items[act].data); hide(); e.preventDefault(); } }
    else if (e.key === 'Escape') hide(); });
  dd.addEventListener('mousedown', e => { e.preventDefault(); const d = e.target.closest('div[data-i]'); if (d) { pick(items[Number(d.dataset.i)].data); hide(); input.blur(); } });
}

/* ---------- vehicles: read from the Vehicles Center, any status, nothing is written back ---------- */
const normalizeReg = v => trim(v).replace(/\s+/g, '').toUpperCase();
function setVehicles(items) {
  state.vehicles = Array.isArray(items) ? items : []; state.vehicleMap = new Map();
  state.vehicles.forEach(v => { const k = normalizeReg(v.reg), o = state.vehicleMap.get(k); if (!o || (o.gone && !v.gone)) state.vehicleMap.set(k, v); });   // the same plate twice: the car we have, not the sold one
}
const findVeh = r => state.vehicleMap.get(normalizeReg(r)) || null;
function fillVehicle(v) {
  state.currentVehicle = v; state.manualRate = false; $('plate').value = v.reg || ''; $('car').value = v.car_display || ''; $('vtype').value = v.type_name || ''; $('color').value = v.color || ''; $('chassis').value = v.chassis_no || '';
  $('salik').value = v.salik_tag || ''; $('kmo').value = v.mileage ?? ''; $('fuelo').value = v.fuel_level || ''; $('loc').value = v.location || 'Dubai'; updateRate(); touched();
}
function updateRate() {
  const d = num($('days').value), info = $('rinfo'), r = state.currentVehicle; if (!r) { info.textContent = ''; recalc(); return; }
  info.textContent = `Daily ${r.daily_rate ?? '-'} · Weekly ${r.weekly_rate ?? '-'} · Monthly ${r.monthly_rate ?? '-'} (per day)`;
  let p = $('plan').value; if (p === 'auto') p = d >= 30 ? 'M' : d >= 7 ? 'W' : 'D';
  const rate = p === 'D' ? r.daily_rate : p === 'W' ? r.weekly_rate : p === 'M' ? r.monthly_rate : null;
  if (!state.manualRate && rate !== null && rate !== undefined && rate !== '') $('pr1').value = rate; recalc();
}

/* ---------- dates, days, amounts ---------- */
const pad = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; let lastDays = 1;
function setMoneyDefaults() { ['pr1', 'pr2', 'pr3', 'pr4', 'pa2', 'pa3', 'pa4', 'dep', 'exc', 'waiv'].forEach(id => { $(id).value = '0.00'; }); $('pa1').value = '0.00'; recalc(); }
function setNowDefaults() { const n = new Date(); n.setSeconds(0, 0); $('outdt').value = iso(n); $('retdt').value = iso(new Date(n.getTime() + 864e5)); $('days').value = 1; lastDays = 1; setMoneyDefaults(); }
function calcDays() { const a = new Date($('outdt').value), b = new Date($('retdt').value); if (isNaN(a) || isNaN(b)) return; const d = r2((b - a) / 864e5); $('days').value = d; lastDays = d; updateRate(); checkExp(); }
function recalc() { const a1 = r2(num($('days').value) * num($('pr1').value)); $('pa1').value = fmt(a1); $('total').textContent = fmt(a1 + num($('pa2').value) + num($('pa3').value) + num($('pa4').value) + num($('dep').value) + num($('waiv').value)); }
function autosize() { q('textarea').forEach(t => { t.style.height = 'auto'; t.style.height = Math.max(t.scrollHeight, 16) + 'px'; }); squeeze(); }
/** the printed page is exactly one A4 page: where wider letters (other computers, phones) push the last line off it, the empty part of the
    remarks gives way. Measured as printed (without the rate plan line and the Save button); nothing changes where everything fits. */
function squeeze() {
  const page = $('sheets').querySelector('.page'), rem = $('rem'), off = q('.noprint', page); rem.style.minHeight = '';
  page.style.height = '297mm'; off.forEach(x => { x.style.display = 'none'; });
  const over = page.scrollHeight - page.clientHeight;
  if (over > 0) { const full = rem.offsetHeight; rem.style.minHeight = '0'; rem.style.height = 'auto'; const text = rem.value ? rem.scrollHeight : 22, want = Math.max(text, full - over) + 'px'; rem.style.minHeight = want; rem.style.height = want; }
  page.style.height = ''; off.forEach(x => { x.style.display = ''; });
}
function pd(s) { const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec((s || '').trim()); return m ? new Date(+m[3], +m[2] - 1, +m[1], 23, 59) : null; }
function checkExp() { const today = new Date(), ret = new Date($('retdt').value); q('label.exp').forEach(l => { const d = pd(l.querySelector('input').value); l.classList.remove('bad', 'warn'); if (!d) return; if (d < today) l.classList.add('bad'); else if (!isNaN(ret) && d < ret) l.classList.add('warn'); }); }

/* ---------- the contract as it is kept (same form as in the separate NRM tool, so old and new contracts open alike) ---------- */
function collect() {
  const fields = {}, history = {};
  q('.page [id]').forEach(el => { if ('value' in el) fields[el.id] = el.value; else fields[el.id] = el.textContent || ''; });
  q('.page [data-h]').forEach(el => { (history[el.dataset.h] || (history[el.dataset.h] = [])).push(el.value || ''); });
  return { version: 1, fields, history };
}
function put(snapshot) {
  const all = q('.page [id]');
  Object.entries((snapshot && snapshot.fields) || {}).forEach(([id, value]) => { if (id === 'saveCnoBtn') return; const el = all.find(x => x.id === id); if (!el) return; if ('value' in el) el.value = value == null ? '' : String(value); else el.textContent = value == null ? '' : String(value); });
  Object.entries((snapshot && snapshot.history) || {}).forEach(([key, values]) => q('.page [data-h]').filter(el => el.dataset.h === key).forEach((el, i) => { el.value = values && values[i] != null ? String(values[i]) : ''; }));
}
function clear(no) {
  q('.page input:not(#cno),.page textarea').forEach(e => { e.value = ''; });
  state.currentVehicle = null; state.manualRate = false; $('plan').value = 'auto'; $('rinfo').textContent = ''; $('total').textContent = '0.00'; $('signame').textContent = ''; $('name').dataset.driverId = ''; $('name').dataset.driverName = '';
  updateSignature(); $('pt1').value = 'Rental charges'; setNowDefaults(); if (no != null) $('cno').value = no; autosize(); checkExp();
}

/* ---------- size on the screen ---------- */
function fit() {
  const need = 210 * 3.7795 + 30, w = document.documentElement.clientWidth || innerWidth; $('sheets').style.zoom = w < need ? w / need : 1;
  if (on.height) on.height(Math.ceil($('sheets').getBoundingClientRect().height));
}
addEventListener('resize', fit);

/* ---------- the working form ---------- */
function wire() {
  $('name').addEventListener('input', () => { const v = trim($('name').value), old = $('name').dataset.driverName || ''; if (!old || old.toUpperCase() !== v.toUpperCase()) { $('name').dataset.driverId = ''; updateSignature(); } syncHirer(); $('name').dataset.driverName = v; });
  ['phone', 'email', 'address'].forEach(id => $(id).addEventListener('input', syncHirer));
  combo($('name'), v => { const t = trim(v).toUpperCase(); return state.drivers.filter(d => !t || `${d.name} ${d.mobile || ''} ${d.eid || ''} ${d.license || ''}`.toUpperCase().includes(t)).slice(0, 60).map(d => ({ main: d.name, sub: d.mobile || d.license || '', data: d })); }, fillDriver);
  $('name').addEventListener('commit', () => { const t = trim($('name').value).toUpperCase(), d = state.drivers.find(x => trim(x.name).toUpperCase() === t);
    // the same driver again: details changed in this contract stay (a driver found by the typed name is filled in)
    if (d && $('name').dataset.driverId !== String(d.id)) fillDriver(d); $('name').dataset.driverName = $('name').value; });
  combo($('plate'), v => { const toks = trim(v).toUpperCase().split(/\s+/).filter(Boolean), exact = normalizeReg(v);
    const hit = state.vehicles.filter(x => { const hay = `${x.reg || ''} ${x.car_display || ''} ${x.year || ''} ${x.type_name || ''} ${x.location || ''}`.toUpperCase(); return toks.every(t => hay.includes(t)) || (exact && normalizeReg(x.reg).includes(exact)); });
    if (exact) hit.sort((a, b) => Number(normalizeReg(a.reg) !== exact) - Number(normalizeReg(b.reg) !== exact));
    return hit.slice(0, 80).map(x => ({ main: `${x.reg || ''} · ${x.car_display || ''}${x.year ? ' ' + x.year : ''}`, sub: `${x.type_name || ''}${x.type_name && x.location ? ' · ' : ''}${x.location || ''}`, data: x })); }, fillVehicle);
  $('plate').addEventListener('commit', () => { const v = findVeh($('plate').value); if (v && normalizeReg((state.currentVehicle || {}).reg) !== normalizeReg(v.reg)) fillVehicle(v); });
  $('plan').addEventListener('change', () => { state.manualRate = false; updateRate(); }); $('pr1').addEventListener('input', () => { state.manualRate = true; recalc(); });
  q('input.hp').forEach(i => i.addEventListener('change', () => { const v = findVeh(i.value), km = i.closest('tr').querySelector('[data-h=kmout]'); if (v) { i.value = v.reg; if (!km.value) km.value = v.mileage ?? ''; } }));
  $('retdt').addEventListener('input', calcDays);
  $('outdt').addEventListener('input', () => { const a = new Date($('outdt').value); if (isNaN(a)) return; $('retdt').value = iso(new Date(a.getTime() + lastDays * 864e5)); calcDays(); });
  $('days').addEventListener('input', () => { const d = num($('days').value); lastDays = d; const a = new Date($('outdt').value); if (!isNaN(a)) $('retdt').value = iso(new Date(a.getTime() + d * 864e5)); updateRate(); checkExp(); });
  ['pa2', 'pa3', 'pa4', 'dep', 'waiv', 'exc'].forEach(id => $(id).addEventListener('input', recalc));
  ['pa2', 'pa3', 'pa4', 'dep', 'waiv', 'exc', 'pa1'].forEach(id => $(id).addEventListener('blur', () => { const e = $(id); if (e.value !== '' && !isNaN(num(e.value))) e.value = fmt(num(e.value)); }));
  q('textarea').forEach(t => t.addEventListener('input', autosize));
  q('[data-c=dob],[data-c=eidIssue],[data-c=eidExpiry],[data-c=licIssue],[data-c=licExpiry]').forEach(e => { e.placeholder = 'dd-mm-yyyy';
    e.addEventListener('blur', () => { const v = e.value.trim(); if (!v) return; const d = v.replace(/\D/g, ''); if (/^\d{8}$/.test(d) && !/[-/.]/.test(v)) e.value = `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}`; else e.value = v.replace(/[/.]/g, '-'); checkExp(); });
    e.addEventListener('input', checkExp); });
  $('saveCnoBtn').addEventListener('click', () => on.save && on.save());
  document.addEventListener('input', touched); document.addEventListener('change', touched);
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); if (on.print) on.print(); } });

window.NRMSheet = {
  /** the form: data = { drivers, vehicles, no, draft } */
  form(data, hooks) {
    on = hooks || {}; setDrivers(data.drivers); setVehicles(data.vehicles); wire();
    clear(data.no);
    if (data.draft) { put(data.draft.snapshot); Object.assign($('name').dataset, data.draft.driver); state.manualRate = data.draft.manualRate; lastDays = num($('days').value); state.currentVehicle = findVeh($('plate').value); updateSignature(); autosize(); checkExp(); }
    if (data.canSave === false) $('saveCnoBtn').remove();
    fit(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { autosize(); fit(); });
  },
  /** a saved contract, only to look at and print */
  saved(record, hooks) {
    on = hooks || {}; state.saved = true; put(record.snapshot);
    q('#saveCnoBtn, .rplan, .dd, .page button').forEach(el => el.remove());
    q('.page input, .page textarea').forEach(el => { el.readOnly = true; el.tabIndex = -1; el.setAttribute('aria-readonly', 'true'); });
    document.body.classList.add('contract-view'); signatureLoad = showSignature(record.sign, $('name').value); autosize(); fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { autosize(); fit(); });
  },
  collect, clear, fillDriver, driverOfForm, setDrivers, setVehicles, fit,
  draft: () => ({ snapshot: collect(), driver: { driverId: $('name').dataset.driverId || '', driverName: $('name').dataset.driverName || '' }, manualRate: state.manualRate }),
  get no() { return trim($('cno').value); }, set no(v) { $('cno').value = v; },
  focus: id => { const e = $(id); if (e) e.focus(); },
  linkDriver(d) { $('name').dataset.driverId = d.id; $('name').dataset.driverName = d.name; updateSignature(); },
  ready: () => signatureLoad
};
if (window.parent !== window && typeof window.parent.NRMSheetReady === 'function') window.parent.NRMSheetReady(window);
})();
