/* =====================================================================
   Vehicles Center — vehicles/app.js
   ---------------------------------------------------------------------
   Fleet register, registrations (RTA), Salik tags, rental rates, status,
   work orders, imports (RTA file + quick-update CSV), reports & exports.
   Uses the shared runtime (assets/js/core.js) → window.PCR.
   Database: migrations/SQL_008.sql (schema "vc", functions vc_*).
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable, Exporter, Libs, Apps, Theme, ROOT, FileView, Skel, Files } = global.PCR;
global.PCR.Time12.start();   // v131: AM / PM

/* ------------------------------ vocabularies ------------------------------ */
const STATUS = {
  available:   { label: 'Available',         tone: 'green',  icon: 'check',    active: true },
  rented:      { label: 'Rented',            tone: 'blue',   icon: 'key',      active: true },
  reserved:    { label: 'Reserved',          tone: 'violet', icon: 'calendar', active: true },
  maintenance: { label: 'Under maintenance', tone: 'amber',  icon: 'wrench',   active: true },
  accident:    { label: 'Accident / repair', tone: 'orange', icon: 'alert',    active: true },
  confiscated: { label: 'Confiscated',       tone: 'rose',   icon: 'lock',     active: true },
  stolen:      { label: 'Stolen',            tone: 'rose',   icon: 'flag',     active: false },
  total_loss:  { label: 'Total loss',        tone: 'slate',  icon: 'x',        active: false },
  sold:        { label: 'Sold',              tone: 'slate',  icon: 'cash',     active: false },
  inactive:    { label: 'Inactive',          tone: 'slate',  icon: 'pause',    active: false }
};
const WO_STATUS = {
  open:          { label: 'Open',              tone: 'sky',   active: true },
  in_progress:   { label: 'In progress',       tone: 'blue',  active: true },
  waiting_parts: { label: 'Waiting for parts', tone: 'amber', active: true },
  completed:     { label: 'Completed',         tone: 'green', active: false },
  cancelled:     { label: 'Cancelled',         tone: 'slate', active: false }
};
// v116: the maintenance categories first; the older ones stay for the orders that have them
const WO_TYPES = { service: 'Oil and filter service', general: 'General maintenance', mechanical: 'Mechanical repair', electrical: 'Electrical repair', tyres: 'Tyres', brakes: 'Brakes', battery: 'Battery',
  ac: 'Air conditioning', accident: 'Accident-related', repair: 'Repair', bodywork: 'Body work', inspection: 'Inspection', registration: 'Registration / passing', cleaning: 'Cleaning', other: 'Other' };
const PRIORITY = { low: { label: 'Low', tone: 'slate' }, normal: { label: 'Normal', tone: 'sky' }, high: { label: 'High', tone: 'amber' }, urgent: { label: 'Urgent', tone: 'rose' } };
const EMIRATES = ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];

/* Every vehicle field: forms, CSV template/import and exports use this one list */
const FIELDS = [
  // identity
  { k: 'chassis_no', l: 'Chassis No', g: 'Vehicle', req: true, mono: true },
  { k: 'make', l: 'Make', g: 'Vehicle' },
  { k: 'model', l: 'Model', g: 'Vehicle' },
  { k: 'model_year', l: 'Model year', g: 'Vehicle', t: 'int' },
  { k: 'color', l: 'Colour', g: 'Vehicle' },
  { k: 'body_type', l: 'Body type', g: 'Vehicle', opts: ['Sedan', 'Hatchback', 'SUV', 'Crossover', 'MPV', 'Pickup', 'Van', 'Coupe', 'Convertible'] },
  { k: 'fuel_type', l: 'Fuel', g: 'Vehicle', opts: ['Petrol', 'Diesel', 'Hybrid', 'Electric'] },
  { k: 'transmission', l: 'Transmission', g: 'Vehicle', opts: ['Automatic', 'Manual'] },
  { k: 'seats', l: 'Seats', g: 'Vehicle', t: 'int' },
  { k: 'fleet_no', l: 'Fleet No', g: 'Vehicle' },
  // plate
  { k: 'plate_no', l: 'Plate No', g: 'Plate', mono: true },
  { k: 'plate_code', l: 'Plate code', g: 'Plate' },
  { k: 'plate_category', l: 'Plate category', g: 'Plate', opts: ['Private', 'Rent a car', 'Commercial', 'Export'] },
  { k: 'emirate', l: 'Emirate', g: 'Plate', opts: EMIRATES },
  // status
  { k: 'status', l: 'Status', g: 'Status', opts: Object.keys(STATUS), optLabel: s => STATUS[s].label },
  { k: 'status_note', l: 'Status note', g: 'Status' },
  { k: 'location', l: 'Location / branch', g: 'Status' },
  // registration & insurance
  { k: 'reg_issue_date', l: 'First registration', g: 'Registration', t: 'date' },
  { k: 'reg_expiry_date', l: 'Registration expiry', g: 'Registration', t: 'date' },
  { k: 'insurance_company', l: 'Insurance company', g: 'Registration' },
  { k: 'insurance_policy_no', l: 'Insurance policy No', g: 'Registration' },
  { k: 'insurance_expiry', l: 'Insurance expiry', g: 'Registration', t: 'date' },
  { k: 'mortgaged_by', l: 'Mortgaged by', g: 'Registration' },
  { k: 'fines_amount', l: 'Traffic fines (AED)', g: 'Registration', t: 'num' },
  { k: 'fines_count', l: 'No. of fines', g: 'Registration', t: 'int' },
  // salik
  { k: 'salik_tag_id', l: 'Salik tag ID', g: 'Salik', mono: true },
  { k: 'salik_account_no', l: 'Salik account No', g: 'Salik' },
  { k: 'salik_tag_date', l: 'Salik tag date', g: 'Salik', t: 'date' },
  { k: 'salik_notes', l: 'Salik notes', g: 'Salik' },
  // rates
  { k: 'rate_daily', l: 'Daily rate', g: 'Rates', t: 'num' },
  { k: 'rate_weekly', l: 'Weekly rate', g: 'Rates', t: 'num' },
  { k: 'rate_monthly', l: 'Monthly rate', g: 'Rates', t: 'num' },
  { k: 'deposit_amount', l: 'Security deposit', g: 'Rates', t: 'num' },
  { k: 'km_limit_daily', l: 'KM limit / day', g: 'Rates', t: 'int' },
  { k: 'km_limit_monthly', l: 'KM limit / month', g: 'Rates', t: 'int' },
  { k: 'extra_km_rate', l: 'Extra KM rate', g: 'Rates', t: 'num' },
  { k: 'insurance_excess', l: 'Insurance excess (AED + VAT)', g: 'Rates', t: 'num' },
  // odometer & service
  { k: 'odometer', l: 'Odometer (km)', g: 'Service', t: 'int' },
  { k: 'odometer_date', l: 'Odometer date', g: 'Service', t: 'date' },
  { k: 'last_service_date', l: 'Last service date', g: 'Service', t: 'date' },
  { k: 'last_service_km', l: 'Last service km', g: 'Service', t: 'int' },
  { k: 'service_interval_km', l: 'Service interval km', g: 'Service', t: 'int' },
  { k: 'next_service_km', l: 'Next service km', g: 'Service', t: 'int' },
  { k: 'next_service_date', l: 'Next service date', g: 'Service', t: 'date' },
  // purchase / disposal
  { k: 'purchase_date', l: 'Purchase date', g: 'Ownership', t: 'date' },
  { k: 'purchase_price', l: 'Purchase price', g: 'Ownership', t: 'num' },
  { k: 'supplier', l: 'Supplier / dealer', g: 'Ownership' },
  { k: 'sale_date', l: 'Sale date', g: 'Ownership', t: 'date' },
  { k: 'sale_price', l: 'Sale price', g: 'Ownership', t: 'num' },
  { k: 'buyer', l: 'Buyer', g: 'Ownership' },
  { k: 'notes', l: 'Notes', g: 'Notes', t: 'text' }
];
const FIELD = Object.fromEntries(FIELDS.map(f => [f.k, f]));
const GROUPS = [...new Set(FIELDS.map(f => f.g))];

/* ------------------------------ state ------------------------------ */
const State = {
  user: null, level: 'view', vehicles: [], byId: new Map(), wos: null, settings: {}, view: null,
  built: {}, tables: {}, events: null, loadedAt: null,
  ui: { fleet: { chip: 'active', make: '', reg: '', loc: '' }, wo: { chip: 'active' }, reg: { chip: 'attention', month: null }, salik: { chip: 'all' }, rates: { mode: 'models' } }
};
const canEdit = () => State.level === 'edit';
const isAdmin = () => State.user && PCR.Perms.isAdmin(State.user);
/** Detailed permission (Users & access): can('vc.workorders', 'delete') */
const can = (area, action) => PCR.Perms.can(State.user, area, action || 'view');
/** Which permission area a vehicle field belongs to */
const fieldArea = k => /^salik/.test(k) ? 'vc.salik' : (/^rate/.test(k) || ['deposit_amount', 'km_limit_daily', 'km_limit_monthly', 'extra_km_rate', 'insurance_excess'].includes(k)) ? 'vc.rates' : /^reg/.test(k) ? 'vc.registrations' : 'vc.fleet';
const canField = k => can(fieldArea(k), 'edit');
const VIEW_AREA = { dashboard: 'vc.dashboard', fleet: 'vc.fleet', summary: 'vc.fleet', registrations: 'vc.registrations', salik: 'vc.salik', rates: 'vc.rates', maintenance: 'vc.maintenance',
  workorders: 'vc.workorders', import: 'vc.import', reports: 'vc.reports', activity: 'vc.activity', settings: 'vc.settings' };
const viewAllowed = v => v === 'import' ? (can('vc.import', 'import') || can('vc.salik', 'import') || can('vc.registrations', 'import')) : can(VIEW_AREA[v]);
const gen = () => Object.assign({ reg_alert_days: 30, service_alert_km: 1500, first_service_km: 10000, currency: 'AED', vat_rate: 5, passing_free_renewals: 2, passing_every_year_brands: 'KAIYI' }, State.settings.general || {});

/* ------------------------------ helpers ------------------------------ */
const V = {
  plate(v) { return [v.plate_code, v.plate_no].filter(Boolean).join(' ') || '—'; },
  plateFull(v) { return [v.emirate, v.plate_category, V.plate(v)].filter(Boolean).join(' · '); },
  name(v) { return [v.make, v.model].filter(Boolean).join(' ') || 'Unknown model'; },
  title(v) { return `${V.name(v)}${v.model_year ? ' ' + v.model_year : ''}`; },
  daysTo(d) { if (!d) return null; const n = U.dayNum(d); return n == null ? null : n - U.todayNum(); },
  regState(v) {
    if (!STATUS[v.status] || !STATUS[v.status].active) return 'off';
    const d = V.daysTo(v.reg_expiry_date);
    if (d == null) return 'none';
    return d < 0 ? 'expired' : d <= gen().reg_alert_days ? 'due' : 'ok';
  },
  /** Passing (RTA inspection) rule:
   *  - the renewal number = year of the renewal − year of the first registration
   *    (RTA file "IssueDate" = first registration; else the registration card; else the model year);
   *  - the first N renewals are free (Settings, default 2): bought 2024 → renewals in 2025 and 2026
   *    without passing, from the 2027 renewal on passing is required;
   *  - brands in Settings (default KAIYI) need passing at every renewal.
   *  The renewal happens at the expiry date, or now when the registration has already expired. */
  passingInfo(v) {
    const g = gen(), free = Number.isFinite(+g.passing_free_renewals) ? +g.passing_free_renewals : 2;
    const brands = String(g.passing_every_year_brands ?? 'KAIYI').split(/[,;\n]+/).map(x => x.trim().toUpperCase()).filter(Boolean);
    const make = `${v.make || ''} ${v.model || ''}`.toUpperCase().trim();
    const renewISO = U.isoDate(v.reg_expiry_date) && U.isoDate(v.reg_expiry_date) > U.todayISO() ? U.isoDate(v.reg_expiry_date) : U.todayISO();
    const renewYear = +renewISO.slice(0, 4);
    const card = Cards.current(v.id);
    const first = U.isoDate(v.reg_issue_date) || (card && U.isoDate(card.reg_date || (card.fields || {}).reg_date)) || null;
    const firstYear = first ? +first.slice(0, 4) : v.model_year ? +v.model_year : null;
    const n = firstYear ? renewYear - firstYear : null;
    const brand = brands.find(b => make === b || make.startsWith(b + ' '));
    // v113: RTA allows a rental car for five years from its purchase date (else the first registration) — then it is de-fleeted
    const start = U.isoDate(v.purchase_date) || first;
    if (start) { const end = `${+start.slice(0, 4) + 5}${start.slice(4)}`;
      if (end <= U.todayISO()) return { k: 'selling', n, first, firstYear, renewYear, sell: end, why: `5 years completed on ${U.fmtDate(end)} (${v.purchase_date ? 'purchased' : 'first registered'} ${U.fmtDate(start)}) — selling cycle, de-fleet as per RTA` }; }
    if (brand) return { k: 'required', n, first, firstYear, renewYear, brand, why: `${brand} — passing at every renewal` };
    if (firstYear == null) return { k: null, n: null, why: 'First registration date unknown' };
    const est = !first;
    const ord = x => x + (['th', 'st', 'nd', 'rd'][(x % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][x % 100] || 'th');
    const k = n > free ? 'required' : 'not_required';
    const why = n < 1 ? `First registered ${firstYear}`
      : `${ord(n)} renewal (${renewYear}) · first registered ${first ? U.fmtDate(first) : firstYear + ' (model year)'} · ${k === 'required' ? `passing from the ${ord(free + 1)} renewal` : `the first ${free} renewals need no passing`}`;
    return { k, n, first, firstYear, renewYear, est, why };
  },
  /** v116: the one service status (PCR.Service in core.js = vc.service_calc in the database) */
  service(v) { return PCR.Service.calc(v.odometer, v.next_service_km, gen().service_alert_km); },
  serviceDue(v) {
    if (!STATUS[v.status] || !STATUS[v.status].active) return false;
    if (PCR.Service.isDue(V.service(v))) return true;
    const d = V.daysTo(v.next_service_date); return d != null && d <= 7;
  },
  bookingText(b, short) {
    const f = t => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(t || '')); return m ? `${m[3]}/${m[2]} ${global.PCR.Time12.fmt(`${m[4]}:${m[5]}`)}` : ''; };
    return short ? `${b.res_no} · ${b.customer || ''}${b.overdue ? ' · delivery overdue' : ''}` : `${b.res_no} for ${b.customer || ''} · ${f(b.open_at)} → ${f(b.close_at)}${b.overdue ? ' · delivery overdue' : ''}`;
  },
  // v123: an open work order puts a free car on "Under maintenance" by itself; a rented car stays Rented and is under maintenance as well
  also: v => v.status === 'rented' && +v.wo_open > 0,
  is: (v, st) => v.status === st || (st === 'maintenance' && V.also(v)),
  statusText: v => `${(STATUS[v.status] || {}).label || v.status}${V.also(v) ? ' · Under maintenance' : ''}`,
  enrich(v) {
    // a reservation holds the car now (SQL_040 "booking"): shown as Reserved — the stored status stays "available"
    if (v.status_db) v.status = v.status_db;
    if (v.booking && v.status === 'available') { v.status_db = 'available'; v.status = 'reserved'; } else delete v.status_db;
    v.plate = V.plate(v); v.name = V.name(v);
    v.reg_days = V.daysTo(v.reg_expiry_date);
    v.reg_state = V.regState(v);
    v.active = !!(STATUS[v.status] && STATUS[v.status].active);
    v.svc = V.service(v);
    v.service_due = V.serviceDue(v);
    v.pass_info = V.passingInfo(v);
    v.passing_auto = v.pass_info.k;
    v.passing = v.reg_passing || v.passing_auto || null;
    v.card = Cards.current(v.id);
    v.search = [v.reg_remark, REMARKS[v.reg_remark_tag] && REMARKS[v.reg_remark_tag].label, v.plate_no, v.plate_code, v.plate, v.chassis_no, v.make, v.model, v.model_year, v.fleet_no, v.salik_tag_id, v.color, v.location,
      STATUS[v.status] && STATUS[v.status].label, v.mortgaged_by, v.notes].filter(x => x != null && x !== '').join(' ').toLowerCase();
    return v;
  },
  set(list) {
    State.vehicles = list.map(V.enrich);
    State.byId = new Map(State.vehicles.map(v => [v.id, v]));
  },
  upsert(v) {
    if (!v) return;
    V.enrich(v);
    const i = State.vehicles.findIndex(x => x.id === v.id);
    if (i >= 0) State.vehicles[i] = v; else State.vehicles.push(v);
    State.byId.set(v.id, v);
  },
  active() { return State.vehicles.filter(v => v.active); }
};

/* ------------------------------ registration follow-up ------------------------------ */
/** Quick remarks (colour coded) and passing states — keep in step with SQL_011 */
const REMARKS = {
  passing_required: { label: 'Passing Required', tone: 'orange' },
  pickup_scheduled: { label: 'Pickup Schedule', tone: 'amber' },
  collected: { label: 'Collected', tone: 'sky' },
  passing_requested: { label: 'Passing Requested', tone: 'violet' },
  passing_completed: { label: 'Passing Completed', tone: 'green' },
  passing_failed: { label: 'Passing Failed', tone: 'rose' }
};
const PASSING = {
  required: { label: 'Passing required', short: 'Required', tone: 'rose' },
  not_required: { label: 'Not required', short: 'Not required', tone: 'slate' },
  done: { label: 'Passing done', short: 'Done', tone: 'green' },
  selling: { label: 'Selling cycle', short: 'Selling cycle', tone: 'rose' }   // v113: 5 years from purchase — de-fleet (RTA), automatic only
};
/** a quick remark also moves the passing state on (only when it says something new) */
const REMARK_PASSING = { passing_required: 'required', passing_failed: 'required', passing_completed: 'done' };
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ------------------------------ registration cards ------------------------------
   An RTA registration card PDF has one car per page (front "Vehicle License" +
   back "Vehicle Information"). On import every page is cut out as its own PDF
   with pdf-lib (the page itself is copied unchanged). The two background
   pictures of the card are the same on every card, so they are stored once
   (vc.card_assets) and replaced by a reference in the stored page; the download
   puts the original picture bytes back → the file is the original card page.   */
const Cards = {
  byVehicle: new Map(), ready: false, missingSql: false, assetCache: new Map(),
  async load() {
    try {
      const list = await API.call('vc_reg_cards');
      this.byVehicle = new Map();
      (list || []).forEach(c => { if (!this.byVehicle.has(c.vehicle_id)) this.byVehicle.set(c.vehicle_id, []); this.byVehicle.get(c.vehicle_id).push(c); });
      this.ready = true; this.missingSql = false;
    } catch (e) {
      this.byVehicle = new Map(); this.ready = true;
      this.missingSql = /vc_reg_cards|function|schema cache/i.test(e.message || '');
    }
  },
  list(vid) { return this.byVehicle.get(vid) || []; },
  kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; },
  current(vid) { const l = this.list(vid); return l.find(c => c.is_current) || l[0] || null; },
  b64ToBytes(b64) { const s = atob(b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; },
  bytesToB64(bytes) { let s = ''; const step = 0x8000; for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode.apply(null, bytes.subarray(i, i + step)); return btoa(s); },
  /** gzip / gunzip in the browser (the stored card page is kept gzip-compressed) */
  async gzip(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); },
  async gunzip(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); },
  async sha256(bytes) { const h = await crypto.subtle.digest('SHA-256', bytes); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); },
  async pdfjs() {
    if (!this._pdfjs) {
      const base = new URL(ROOT + 'collection-center/js/vendor/pdfjs/', location.href).href;
      this._pdfjs = import(base + 'pdf.min.js').then(m => { m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js'; return m; })
        .catch(e => { this._pdfjs = null; throw new Error('The PDF reader could not be loaded (' + e.message + ').'); });
    }
    return this._pdfjs;
  },
  fileName(c, v) {
    const plate = (c.traffic_plate || (v ? V.plate(v) : '') || '').replace(/[\\/:*?"<>|]+/g, '-').trim();
    const exp = c.expiry_date ? ' exp ' + U.fmtDate(c.expiry_date).replace(/ /g, '-') : '';
    return `Registration card ${plate || ''} ${v ? V.name(v) : ''}${exp}`.replace(/\s+/g, ' ').trim() + '.pdf';
  },
  /** Build the original single-page PDF of a stored card */
  async build(cardId) {
    await Libs.load('pdflib');
    const f = await API.call('vc_reg_card_file', { p_id: cardId });
    for (const sha of f.assets || []) {
      if (!this.assetCache.has(sha)) { const a = await API.call('vc_card_asset', { p_sha: sha }); this.assetCache.set(sha, await Files.bytes(a, 'data')); }   // database or Storage
    }
    const { PDFDocument, PDFName, PDFRawStream } = global.PDFLib;
    let stored = await Files.bytes(f, 'pdf');
    if (stored[0] === 0x1f && stored[1] === 0x8b) stored = await this.gunzip(stored);   // v28+: gzip-compressed
    const doc = await PDFDocument.load(stored, { updateMetadata: false });
    for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      const mark = obj.dict.get(PDFName.of('PRSAsset'));
      if (!mark) continue;
      const sha = mark.decodeText ? mark.decodeText() : String(mark.asString ? mark.asString() : mark);
      const data = this.assetCache.get(sha);
      if (!data) throw new Error('A picture of this card is missing.');
      obj.dict.delete(PDFName.of('PRSAsset'));
      doc.context.assign(ref, PDFRawStream.of(obj.dict, data));
    }
    return { bytes: await doc.save({ useObjectStreams: false }), file: f };
  },
  async download(cardId, open) {
    const c = [...this.byVehicle.values()].flat().find(x => x.id === cardId);
    const v = c ? State.byId.get(c.vehicle_id) : null;
    // open: the viewer shows at once with a skeleton and the PDF fills in (no blank tab while it is built)
    if (open && FileView) return FileView.open({ key: 'card' + cardId, title: 'Registration card', sub: v ? U.esc(`${V.plate(v)} · ${V.title(v)}`) : '', name: this.fileName(c || {}, v), mime: 'application/pdf',
      load: async () => new Blob([(await this.build(cardId)).bytes], { type: 'application/pdf' }) });
    const win = open ? window.open('', '_blank') : null;
    try {
      Toast.show(open ? 'Opening the registration card…' : 'Preparing the registration card…');
      const { bytes } = await this.build(cardId);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      if (win) win.location.href = url;
      else { const a = document.createElement('a'); a.href = url; a.download = this.fileName(c || {}, v); document.body.appendChild(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { if (win) win.close(); Toast.err('Could not get the registration card', e.message); }
  },

  /* ---------- reading a card PDF ---------- */
  AR: {
    emirate: { 'دبي': 'Dubai', 'ديب': 'Dubai', 'ابوظبي': 'Abu Dhabi', 'أبوظبي': 'Abu Dhabi', 'ابو ظبي': 'Abu Dhabi', 'أبو ظبي': 'Abu Dhabi', 'الشارقة': 'Sharjah', 'عجمان': 'Ajman', 'ام القيوين': 'Umm Al Quwain', 'أم القيوين': 'Umm Al Quwain', 'راس الخيمة': 'Ras Al Khaimah', 'رأس الخيمة': 'Ras Al Khaimah', 'الفجيرة': 'Fujairah' },
    category: { 'خصوصي': 'Private', 'اجرة': 'Taxi', 'أجرة': 'Taxi', 'تجاري': 'Commercial', 'نقل عام': 'Public transport', 'تأجير': 'Rental', 'تاجير': 'Rental', 'دراجة': 'Motorcycle' },
    insType: { 'شامل': 'Comprehensive', 'ضد الغير': 'Third party', 'طرف ثالث': 'Third party' },
    color: { 'فضي': 'Silver', 'ابيض': 'White', 'أبيض': 'White', 'اسود': 'Black', 'أسود': 'Black', 'رمادي': 'Grey', 'احمر': 'Red', 'أحمر': 'Red', 'ازرق': 'Blue', 'أزرق': 'Blue', 'بني': 'Brown', 'ذهبي': 'Gold', 'اخضر': 'Green', 'أخضر': 'Green', 'بيج': 'Beige', 'برتقالي': 'Orange', 'اصفر': 'Yellow', 'أصفر': 'Yellow', 'عنابي': 'Maroon', 'كحلي': 'Navy', 'بنفسجي': 'Purple', 'برونزي': 'Bronze', 'نبيتي': 'Burgundy', 'سماوي': 'Sky blue', 'رصاصي': 'Grey', 'فيروزي': 'Turquoise' },
    klass: { 'استيشن': 'Station wagon', 'صالون': 'Saloon', 'بيك اب': 'Pick-up', 'بيكب': 'Pick-up', 'باص': 'Bus', 'فان': 'Van', 'كوبيه': 'Coupe', 'هاتشباك': 'Hatchback', 'دراجة نارية': 'Motorcycle', 'جيب': 'SUV' },
    insurer: { 'شركة الامارات للتامين': 'Emirates Insurance Company', 'شركة الإمارات للتأمين': 'Emirates Insurance Company' }
  },
  ar(map, s) {
    const k = String(s || '').normalize('NFKC').replace(/[.‏‎]/g, '').replace(/\s+/g, ' ').trim(); if (!k) return '';
    const norm = x => String(x).normalize('NFKC').replace(/\s+/g, ' ').trim();
    const cands = [k, [...k].reverse().join('').trim(), k.split(' ').reverse().join(' ')];
    for (const c of cands) for (const [key, val] of Object.entries(map)) if (norm(key) === c) return val;
    // a longer text that starts with a known name (e.g. "شركة الامارات للتامين ( فرع من شرك…")
    for (const c of cands) for (const [key, val] of Object.entries(map)) if (norm(key).length >= 6 && c.startsWith(norm(key))) return val;
    return '';
  },
  date(s) { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(String(s || '').trim()); return m ? `${m[3]}-${U.pad(+m[2])}-${U.pad(+m[1])}` : null; },
  /** Read the values of one card page from its text.
   *  v108: by LINES and their content, not fixed distances — RTA prints the card in two layouts (10 pt text with
   *  "30-11-2027" dates, and the bulk download: 12.4 pt text, "15/11/2027" dates, Arabic split into single letters
   *  in visual order). Rows are grouped by height; each field is taken from the row it belongs to. */
  parsePage(items, W, H) {
    const it = items.map(t => ({ s: String(t.str || '').normalize('NFKC').replace(/\s+/g, ' ').trim(), raw: String(t.str || ''), x: t.transform[4], y: H - t.transform[5], w: t.width || 0, fs: Math.abs(t.transform[0]) || 10 }))
      .filter(o => o.s);
    if (!it.length) return { ok: false, error: 'No text on this page (a scanned picture?)' };
    const mid = W / 2;
    const fsz = it.map(o => o.fs).sort((a, b) => a - b)[Math.floor(it.length / 2)] || 10, tol = Math.max(3, fsz * 0.4);
    // rows: items within tol of each other's height
    const rows = [];
    it.slice().sort((a, b) => a.y - b.y).forEach(o => { const r = rows.find(z => Math.abs(z.y - o.y) <= tol); if (r) { r.items.push(o); r.y = (r.y * (r.items.length - 1) + o.y) / r.items.length; } else rows.push({ y: o.y, items: [o] }); });
    rows.sort((a, b) => a.y - b.y); rows.forEach(r => r.items.sort((a, b) => a.x - b.x));
    const AR_RE = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
    const side = (r, sd) => !r ? [] : r.items.filter(o => sd === 'L' ? o.x + o.w / 2 < mid : sd === 'R' ? o.x + o.w / 2 >= mid : true);
    // text of a set of items: Latin left to right; Arabic split into single letters (visual order) is put back
    // pdf.js puts some multi-letter pieces in reading order already and leaves others reversed: both readings are
    // kept; a name is looked up in either (rev = also turn the multi-letter pieces)
    const text = (list, rev) => {
      if (!list.length) return '';
      const ar = list.filter(o => AR_RE.test(o.s));
      if (ar.length >= 3 && ar.length >= list.length * 0.6) {
        const vs = list.slice().sort((a, b) => b.x - a.x); let out = '';
        vs.forEach((o, i) => { const prev = vs[i - 1]; if (prev && prev.x - (o.x + o.w) > o.fs * 0.22) out += ' '; out += rev || [...o.raw].length === 1 ? [...o.raw].reverse().join('') : o.raw; });
        return out.normalize('NFKC').replace(/\s+/g, ' ').trim();
      }
      return list.map(o => o.s).join(' ').replace(/\s+/g, ' ').trim();
    };
    const T = (r, sd) => text(side(r, sd));
    const M = (map, r, sd) => this.ar(map, text(side(r, sd))) || this.ar(map, text(side(r, sd), true));
    const isDate = s => /^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}$/.test(s);
    const dateIn = (r, sd) => { const o = side(r, sd).find(z => isDate(z.s)); return o ? this.date(o.s) : null; };
    const PLATE = /^([A-Z0-9]{1,3})\s*\/\s*(\d{1,7})$/i;
    const VIN = /^[A-HJ-NPR-Z0-9]{11,17}$/i;
    const topRow = rows.find(r => r.y < H * 0.45 && r.items.some(o => PLATE.test(o.s) || /^\d{1,7}$/.test(o.s))) || rows.find(r => r.y < H * 0.45);
    if (!topRow) return { ok: false, error: 'This page does not look like a registration card' };
    const f = {};
    const plateItem = topRow.items.find(o => PLATE.test(o.s)) || topRow.items.find(o => /^\d{1,7}$/.test(o.s)) || topRow.items[0];
    f.traffic_plate = plateItem.s;
    const pm = PLATE.exec(plateItem.s) || /^()(\d{1,7})$/.exec(plateItem.s);
    if (pm) { f.plate_code = (pm[1] || '').toUpperCase() || null; f.plate_no = pm[2]; }
    const ti = rows.indexOf(topRow), after = rows.slice(ti + 1);
    // the first row with two dates: expiry (left) and registration date (right); the next with a date: insurance
    const dRow = after.find(r => r.y < H * 0.55 && dateIn(r, 'L') && dateIn(r, 'R'));
    const di = dRow ? after.indexOf(dRow) : -1;
    const head = di >= 0 ? after.slice(0, di) : after.filter(r => r.y < H * 0.4);
    // place (emirate) right under the plate; then the TC number + category; the owner in Arabic and in English
    const placeRow = head[0] && !head[0].items.some(o => /^\d{6,}$/.test(o.s)) ? head[0] : null;
    if (placeRow) { f.place_ar = T(placeRow, ''); f.emirate = M(this.AR.emirate, placeRow, ''); }
    const tcRow = head.find(r => r.items.some(o => /^\d{6,10}$/.test(o.s)));
    if (tcRow) { f.tc_no = (tcRow.items.find(o => /^\d{6,10}$/.test(o.s)) || {}).s; f.category_ar = T(tcRow, 'R'); f.category = M(this.AR.category, tcRow, 'R'); }
    const rest = head.filter(r => r !== placeRow && r !== tcRow);
    const ownAr = rest.find(r => AR_RE.test(T(r, ''))), ownEn = rest.find(r => r !== ownAr && /[A-Z]{3}/.test(T(r, '')));
    if (ownAr) f.owner_ar = T(ownAr, '');
    if (ownEn) f.owner = T(ownEn, '');
    const nat = rest.find(r => r !== ownAr && r !== ownEn); if (nat) f.nationality = T(nat, '');
    if (dRow) {
      f.expiry_date = dateIn(dRow, 'L'); f.reg_date = dateIn(dRow, 'R');
      const after2 = after.slice(di + 1);
      const iRow = after2.find(r => r.y < H * 0.6 && dateIn(r, 'L'));
      if (iRow) {
        f.insurance_expiry = dateIn(iRow, 'L'); f.insurer_ar = T(iRow, 'R'); f.insurer = M(this.AR.insurer, iRow, 'R');
        const pRow = after2[after2.indexOf(iRow) + 1];
        if (pRow && pRow.y < H * 0.6 && side(pRow, 'L').some(o => /\d+\/\d+/.test(o.s))) {
          f.policy_no = T(pRow, 'L'); f.insurance_type_ar = T(pRow, 'R'); f.insurance_type = M(this.AR.insType, pRow, 'R');
          const mRow = after2[after2.indexOf(pRow) + 1];
          if (mRow && mRow.y < H * 0.5 && !mRow.items.some(o => /^\d{4}$/.test(o.s))) f.mortgage_by = T(mRow, '');
        }
      }
    }
    // vehicle part, from the chassis number up: engine · weights (when printed) · type / make · class / colour · origin · year / passengers
    const vinRow = rows.slice().reverse().find(r => r.y > H * 0.4 && r.items.some(o => VIN.test(o.s) && /\d/.test(o.s) && /[A-Z]/i.test(o.s) && o.s.length >= 11));
    if (vinRow) {
      const vin = vinRow.items.filter(o => VIN.test(o.s)).sort((a, b) => b.s.length - a.s.length)[0];
      f.chassis_no = vin.s.toUpperCase();
      const up = rows.filter(r => r.y < vinRow.y && r.y > (dRow ? dRow.y : H * 0.4)).reverse();
      let k = 0;
      const eng = up[k]; if (eng && !eng.items.some(o => /^\d{4}$/.test(o.s) && /^(19|20)\d\d$/.test(o.s))) { f.engine_no = T(eng, ''); k++; }
      const wt = up[k]; if (wt && wt.items.every(o => /^(null|\d+(\.\d+)?)?\s*(k\.?g\.?)?$/i.test(o.s))) {
        f.gvw = T(wt, 'L').replace(/^null\s*/i, '').trim(); f.empty_weight = T(wt, 'R').replace(/^null\s*/i, '').trim(); k++; }
      const mk = up[k]; if (mk) { f.vehicle_type = T(mk, 'L'); f.make_ar = T(mk, 'R'); k++; }
      const cl = up[k]; if (cl) { f.class_ar = T(cl, 'L'); f.vehicle_class = M(this.AR.klass, cl, 'L'); f.color_ar = T(cl, 'R'); f.color = M(this.AR.color, cl, 'R'); k++; }
      const og = up[k]; if (og) { f.origin = T(og, 'L'); f.origin_ar = T(og, 'R'); k++; }
      const yr = up[k]; if (yr) { const my = T(yr, 'L'); f.model_year = /^\d{4}$/.test(my) ? +my : null; const ps = T(yr, 'R'); f.passengers = /^\d{1,3}$/.test(ps) ? +ps : null; }
    }
    Object.keys(f).forEach(k => { if (f[k] === '' || f[k] == null) delete f[k]; });
    const ok = !!(f.chassis_no || f.plate_no) && !!f.expiry_date;
    return { ok, fields: f, error: ok ? '' : `The ${!(f.chassis_no || f.plate_no) ? 'plate / chassis number' : 'expiry date'} could not be read` };
  },
  /** Read every page of a card PDF; returns [{ page_no, fields, fingerprint, ok, error }] */
  async readPdf(bytes) {
    const pdfjs = await this.pdfjs();
    const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const r = this.parsePage(tc.items, vp.width, vp.height);
      const text = tc.items.map(t => String(t.str || '').normalize('NFKC').trim()).filter(Boolean).join('|');
      r.page_no = n;
      r.fingerprint = await this.sha256(new TextEncoder().encode(text));
      pages.push(r);
    }
    return pages;
  },
  /** Cut one page out (unchanged) and make it small for storage:
   *  - every large part that is the same on all cards of the file (the two background
   *    pictures, the embedded font and its character map) is taken out and stored once
   *    (vc.card_assets), leaving a /PRSAsset reference — only the card's own text stays;
   *  - what is left is gzip-compressed.
   *  ≈ 2–3 KB per card instead of ≈ 380 KB. Cards.build() reverses both steps exactly. */
  async splitPage(src, index) {
    const { PDFDocument, PDFName, PDFRawStream, PDFString, PDFRef, PDFArray } = global.PDFLib;
    const out = await PDFDocument.create({ updateMetadata: false });
    const [pg] = await out.copyPages(src, [index]);
    out.addPage(pg);
    const own = new Set(), c = pg.node.get(PDFName.of('Contents'));
    if (c instanceof PDFRef) own.add(c.toString()); else if (c instanceof PDFArray) c.asArray().forEach(r => own.add(r.toString()));
    const assets = [];
    for (const [ref, obj] of out.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream) || own.has(ref.toString()) || obj.contents.length < 1024) continue;
      const sha = await this.sha256(obj.contents);
      if (!assets.some(a => a.sha === sha)) assets.push({ sha, data: obj.contents });
      obj.dict.set(PDFName.of('PRSAsset'), PDFString.of(sha));
      out.context.assign(ref, PDFRawStream.of(obj.dict, new Uint8Array(0)));
    }
    const plain = await out.save({ useObjectStreams: false });
    return { pdf: await this.gzip(plain), assets, plainSize: plain.length };
  }
};

/* ------------------------------ renderers ------------------------------ */
const R = {
  vstatus(v, sm) { return R.status(v.status, sm) + (V.also(v) ? ` <span class="chip ${sm ? 'sm ' : ''}t-amber" title="Work order open">Under maintenance</span>` : ''); },   // v123: both for a rented car
  status(s, sm) { const x = STATUS[s] || { label: s || '—', tone: 'slate' }; return `<span class="chip ${sm ? 'sm ' : ''}t-${x.tone}">${U.esc(x.label)}</span>`; },
  wo(s) { const x = WO_STATUS[s] || { label: s, tone: 'slate' }; return `<span class="chip sm t-${x.tone}">${U.esc(x.label)}</span>`; },
  prio(p) { const x = PRIORITY[p] || PRIORITY.normal; return `<span class="chip sm plain t-${x.tone}">${x.label}</span>`; },
  reg(v) {
    const d = v.reg_days;
    if (v.reg_state === 'off') return v.reg_expiry_date ? `<span class="muted">${U.fmtDate(v.reg_expiry_date)}</span>` : '—';
    if (d == null) return '<span class="chip sm t-slate">No expiry</span>';
    const tone = v.reg_state === 'expired' ? 'rose' : v.reg_state === 'due' ? 'amber' : 'green';
    const txt = d < 0 ? `expired ${-d}d ago` : d === 0 ? 'expires today' : `${d}d left`;
    return `<span class="reg-cell"><span>${U.fmtDate(v.reg_expiry_date)}</span><span class="chip sm t-${tone}">${txt}</span></span>`;
  },
  plate(v) { return `<span class="plate"><i>${U.esc(v.plate_code || '')}</i>${U.esc(v.plate_no || '—')}</span>`; },
  vehicle(v) { return `<div class="cell-main">${U.esc(V.name(v))}${v.model_year ? ` <span class="muted">${v.model_year}</span>` : ''}</div><span class="cell-sub mono">${U.esc(v.chassis_no)}</span>`; },
  money(n) { return n == null || n === '' ? '<span class="muted">—</span>' : `<span class="amt">AED ${U.money(n)}</span>`; },
  ago(ts) {
    if (!ts) return '';
    const s = (Date.now() - new Date(ts).getTime()) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 86400 * 30) return Math.floor(s / 86400) + 'd ago'; return U.fmtDate(new Date(ts));
  },
  input(f, v, opt) {
    opt = opt || {};
    const val = v == null ? '' : v;
    const id = (opt.prefix || 'f_') + f.k, dis = opt.disabled ? 'disabled' : '';
    let ctl;
    if (f.opts) {
      const opts = f.opts.slice(); if (val && !opts.includes(val)) opts.unshift(val);
      ctl = `<select class="select" id="${id}" data-k="${f.k}" ${dis}>${f.k === 'status' ? '' : '<option value=""></option>'}${opts.map(o => `<option value="${U.esc(o)}" ${String(o) === String(val) ? 'selected' : ''}>${U.esc(f.optLabel ? f.optLabel(o) : o)}</option>`).join('')}</select>`;
    } else if (f.t === 'text') ctl = `<textarea class="input" id="${id}" data-k="${f.k}" rows="3" ${dis}>${U.esc(val)}</textarea>`;
    else {
      const type = f.t === 'date' ? 'date' : (f.t === 'num' || f.t === 'int') ? 'number' : 'text';
      ctl = `<input class="input${f.mono ? ' mono' : ''}" id="${id}" data-k="${f.k}" type="${type}" ${f.t === 'num' ? 'step="0.01" min="0"' : f.t === 'int' ? 'step="1" min="0"' : ''} value="${U.esc(f.t === 'date' ? (U.isoDate(val) || '') : val)}" ${dis}>`;
    }
    return `<label class="field${f.t === 'text' ? ' span-all' : ''}"><span>${U.esc(f.l)}${f.req ? ' *' : ''}</span>${ctl}</label>`;
  }
};

/** Read inputs [data-k] inside a container → patch with only changed values */
function readForm(box, orig) {
  const out = {};
  $$('[data-k]', box).forEach(el => {
    const f = FIELD[el.dataset.k]; if (!f) return;
    let v = el.value.trim();
    if (f.t === 'num') v = v === '' ? null : U.r2(+v);
    else if (f.t === 'int') v = v === '' ? null : Math.round(+v);
    else if (v === '') v = null;
    const o = orig ? orig[f.k] : undefined;
    const same = f.t === 'date' ? (U.isoDate(o) || null) === v : (o == null ? null : (f.t === 'num' || f.t === 'int') ? +o : String(o)) === v;
    if (!orig || !same) out[f.k] = v;
  });
  return out;
}

/* =====================================================================
   App shell — boot, session, routing, data
   ===================================================================== */
const VIEW_META = {
  dashboard:     ['Dashboard', 'Fleet at a glance: status, registrations, fines and maintenance'],
  fleet:         ['Vehicles', 'Every vehicle in the fleet · click a row for the full vehicle panel'],
  summary:       ['Fines summary', 'One row per vehicle: registration, traffic fines, non-payable, not matched to a rental, unpaid'],
  registrations: ['Registrations', 'RTA registration expiry, insurance, mortgage and traffic fines'],
  salik:         ['Salik tags', 'Salik tag ID for every vehicle'],
  rates:         ['Rental rates', 'Daily, weekly and monthly rates — per model or per vehicle'],
  maintenance:   ['Maintenance', 'Service status of every car, customer mileage, work orders and reports'],
  workorders:    ['Work orders', 'Service, repairs and maintenance jobs · create, track and print'],
  import:        ['Import & update', 'RTA vehicles file, Salik tag list and the quick-update CSV · nothing is deleted'],
  reports:       ['Reports', 'Fleet, status, registration, fines, work-order and single-vehicle reports'],
  activity:      ['Activity', 'Every change to every vehicle'],
  settings:      ['Settings', 'Alerts, work-order print settings and your account']
};

const App = {
  async boot() {
    Exporter.meta = () => ({ company: 'Premium Car Rentals', user: State.user ? State.user.username : '', brand: 'Vehicles Center' });
    API.onExpired = () => this.toLogin(true);
    try { API.init(); } catch (e) { this.hideBoot(); return Toast.err(e.message); }
    const s = API.loadSession();
    if (!s || !s.token) return this.toLogin();
    API.token = s.token;
    try { await this.load(true); }
    catch (e) {
      if (/access|SESSION|sign in/i.test(e.message)) {
        if (/do not have access/i.test(e.message)) { location.replace(ROOT + '?denied=vc'); return; }
        return this.toLogin();
      }
      this.hideBoot(); $('#app').hidden = false;
      $('#views').innerHTML = PCRAed.mark(`<div class="card empty-state"><div class="dz-ico">${icon('database')}</div><h3>The Vehicles Center could not be opened</h3><p>${U.esc(e.message)}</p><button class="btn btn-primary" onclick="location.reload()">${icon('refresh')}Try again</button></div>`);
      return;
    }
    await this.enter();
    this.hideBoot();
  },
  hideBoot() { const b = $('#boot'); if (!b) return; b.classList.add('out'); setTimeout(() => b.remove(), 350); },
  toLogin(expired) { API.clearSession(); location.replace(ROOT + '?' + (expired ? 'expired=1&' : '') + 'next=' + encodeURIComponent('vehicles/' + location.hash)); },
  async logout() {
    try { if (API.token) await API.rpc('dw_logout', { p_token: API.token }); } catch (e) { /* ignore */ }
    API.clearSession(); API.token = null; location.replace(ROOT);
  },

  /** Load the whole fleet (one call) + work orders. initial=true on page load. */
  async load(initial, manual) {
    const btn = $('#refreshBtn'); if (btn) btn.classList.add('spin');
    try {
      // the dashboard's "recent changes" is asked for at the same time (it used to wait for the fleet first)
      if (initial) { State.feedP = API.call('vc_recent_events', { p_limit: 12 }); State.feedP.catch(() => { /* shown by the feed */ }); }
      const [b, w] = await Promise.all([API.call('vc_bootstrap'), API.call('vc_work_orders', { p_vehicle: null }), Cards.load(), global.VCMaint ? global.VCMaint.load() : null]);
      State.user = b.user;
      State.level = b.user.role === 'admin' ? 'edit' : (b.user.vc_access || 'none');
      State.settings = b.settings || {};
      V.set(b.vehicles || []);
      State.wos = (w || []).map(WO.enrich);
      State.loadedAt = new Date();
      if (!initial) { State.built = {}; this.badges(); this.route(); if (Drawer.id) Drawer.render(); if (manual) Toast.ok('Fleet reloaded', `${U.plural(State.vehicles.length, 'vehicle')} · ${U.plural(State.wos.length, 'work order')}`); }
    } finally { if (btn) btn.classList.remove('spin'); }
  },
  /** Replace one vehicle after a save, refresh what shows it */
  vehicleChanged(v) {
    V.upsert(v);
    if (global.VCMaint) global.VCMaint.stale(v.id);   // its service / customer / follow-up line is read again
    this.badges();
    if (Drawer.id === v.id) Drawer.render();
    this.refreshView();
  },
  refreshView() {
    const v = State.view; if (!v) return;
    if (Views[v] && Views[v].update && State.built[v]) Views[v].update($('#view-' + v));
    else this.route();
  },
  async enter() {
    $('#app').hidden = false;
    await PCR.Shell.mount('vc', State.user);
    PCR.Shell.nav(VIEW_AREA);
    const imp = $('#nav a[data-view="import"]'); if (imp) imp.hidden = !viewAllowed('import');
    PCR.Shell.nav({});
    PCR.DataTable.canExport = () => can(State.view === 'maintenance' ? 'vc.maintenance' : State.view === 'workorders' ? 'vc.workorders' : State.view === 'reports' ? 'vc.reports' : 'vc.fleet', 'export');
    $('#addVehicleBtn').hidden = !can('vc.fleet', 'add');
    try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
    this.bindShell();
    this.badges();
    this.route();
  },
  bindShell() {
    window.addEventListener('hashchange', () => this.route());
    if ($('#logoutBtn')) $('#logoutBtn').addEventListener('click', async () => { if (await Modal.confirm('Sign out?', 'You will need your user ID and password to sign in again.', 'Sign out')) this.logout(); });
    $('#refreshBtn').addEventListener('click', () => this.load(false, true).catch(e => Toast.err('Could not reload', e.message)));
    $('#addVehicleBtn').addEventListener('click', () => Forms.vehicle(null));
    Theme.bindButton($('#themeBtn'));
    $('#sideCollapse').addEventListener('click', () => { const c = $('#app').classList.toggle('collapsed'); try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ } });
    $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('menu-open'));
    $('#nav').addEventListener('click', () => $('#app').classList.remove('menu-open'));
    $('#scrim').addEventListener('click', () => Drawer.close());
    document.addEventListener('click', e => { if (!e.target.closest('[data-dd]')) $$('.dd.open').forEach(d => d.classList.remove('open')); });
    document.addEventListener('click', e => {
      const dd = e.target.closest('[data-dd] > .btn');
      if (dd && !e.target.closest('.dt')) { const p = dd.parentElement; const was = p.classList.contains('open'); $$('.dd.open').forEach(d => d.classList.remove('open')); if (!was) p.classList.add('open'); e.stopPropagation(); }
      const vo = e.target.closest('[data-open-vehicle]');
      if (vo) { e.preventDefault(); Drawer.open(+vo.dataset.openVehicle); }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { if (!$('#modalWrap').hidden) return; if ($('#drawer').classList.contains('open')) Drawer.close(); else $('#gsResults').hidden = true; }
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#gsInput').focus(); }
    });
    this.bindSearch();
  },
  bindSearch() {
    const inp = $('#gsInput'), box = $('#gsResults');
    let idx = 0, results = [];
    const draw = () => {
      box.innerHTML = PCRAed.mark(results.length ? results.map((v, i) => `<div class="gs-item ${i === idx ? 'active' : ''}" data-id="${v.id}">
          <span class="avatar vc-av">${icon('car')}</span><div style="min-width:0"><b>${U.esc(v.plate)} · ${U.esc(V.title(v))}</b><small class="mono">${U.esc(v.chassis_no)}${v.salik_tag_id ? ' · Salik ' + U.esc(v.salik_tag_id) : ''}</small></div>
          <span class="stage">${R.vstatus(v, true)}</span></div>`).join('') : '<div class="gs-empty">No matching vehicle</div>');
    };
    inp.addEventListener('input', U.debounce(() => {
      const q = inp.value.trim().toLowerCase();
      if (!q) { box.hidden = true; return; }
      const terms = q.split(/\s+/), qs = q.replace(/\s+/g, '');
      results = State.vehicles.filter(v => terms.every(t => v.search.includes(t)) || (qs.length >= 3 && (v.plate.replace(/\s/g, '').toLowerCase().includes(qs) || v.chassis_no.toLowerCase().includes(qs))))
        .sort((a, b) => (b.active - a.active)).slice(0, 8);
      idx = 0; draw(); box.hidden = false;
    }, 100));
    inp.addEventListener('keydown', e => {
      if (box.hidden) return;
      if (e.key === 'ArrowDown') { idx = Math.min(results.length - 1, idx + 1); draw(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); draw(); e.preventDefault(); }
      if (e.key === 'Enter' && results[idx]) { Drawer.open(results[idx].id); box.hidden = true; inp.blur(); }
    });
    box.addEventListener('click', e => { const it = e.target.closest('[data-id]'); if (it) { Drawer.open(+it.dataset.id); box.hidden = true; } });
    document.addEventListener('click', e => { if (!e.target.closest('#globalSearch')) box.hidden = true; });
  },
  badges() {
    const act = V.active();
    const set = (k, n) => { const b = $(`[data-badge="${k}"]`); if (b) { b.textContent = n ? U.int(n) : ''; b.hidden = !n; } };
    set('fleet', act.length);
    set('registrations', act.filter(v => v.reg_state === 'expired' || v.reg_state === 'due').length);
    set('salik', act.filter(v => !v.salik_tag_id).length);
    set('maintenance', act.filter(v => v.svc.state === 'over' || v.svc.state === 'due').length);
    set('workorders', (State.wos || []).filter(w => WO_STATUS[w.status] && WO_STATUS[w.status].active).length);
  },
  route() {
    let v = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard');
    // v103: #/vehicle/<id> — one vehicle (home page global search)
    const one = /^vehicle\/(\d+)$/.exec(v);
    if (one) { history.replaceState(null, '', '#/fleet'); v = 'fleet'; let n = 0; const go = () => (State.byId.has(+one[1]) ? Drawer.open(+one[1]) : ++n < 75 ? setTimeout(go, 200) : Toast.warn('Vehicle not found')); setTimeout(go, 0); }
    // v118: #/workorder/<id> — one work order (search of the whole of PRS)
    const wone = /^workorder\/(\d+)$/.exec(v);
    if (wone) { history.replaceState(null, '', '#/workorders'); v = 'workorders'; let n = 0; const go = () => ((State.wos || []).some(w => w.id === +wone[1]) ? WO.edit(+wone[1]) : ++n < 75 ? setTimeout(go, 200) : Toast.warn('Work order not found')); setTimeout(go, 0); }
    // v116: #/service/<vehicle>?km= — a new service order for this car (closing of a rental, exchange) · #/maintenance/<vehicle>
    const svo = /^(service|maintenance)\/(\d+)$/.exec(v);
    if (svo) { const q = new URLSearchParams(location.hash.split('?')[1] || ''); history.replaceState(null, '', '#/maintenance'); v = 'maintenance'; const vid = +svo[2]; let n = 0;
      const go = () => (State.byId.has(vid) ? (svo[1] === 'service' ? WO.edit(null, vid, { wo_type: 'service', odometer: q.get('km') || undefined }) : Drawer.open(vid, 'service')) : ++n < 75 ? setTimeout(go, 200) : Toast.warn('Vehicle not found')); setTimeout(go, 0); }
    if (!VIEW_META[v]) v = 'dashboard';
    if (!viewAllowed(v)) { const first = Object.keys(VIEW_META).find(viewAllowed); if (first && first !== v) { location.replace('#/' + first); return; } }
    State.view = v;
    $$('#nav a[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === v));
    $$('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
    $('#pageTitle').textContent = VIEW_META[v][0];
    $('#pageSub').textContent = VIEW_META[v][1];
    PCR.Shell.title(VIEW_META[v][0]);
    const el = $('#view-' + v);
    const always = ['dashboard', 'activity', 'settings', 'reports'];
    if (always.includes(v) || !State.built[v]) { Views[v].build(el); State.built[v] = true; }
    if (Views[v].update) Views[v].update(el);
    $('.views').scrollTop = 0; window.scrollTo(0, 0);
  }
};
const Views = {};

/** Save a vehicle patch (id null = new). Returns the saved vehicle. */
/** v117: a Salik tag that is still on a car that left the fleet is moved after a question */
async function saveCall(id, patch) {
  try { return await API.call('vc_save_vehicle', { p_id: id, p_data: patch }); }
  catch (e) {
    if (!id || !/SALIK_OFF:/.test(e.message) || !patch.salik_tag_id) throw e;
    if (!(await Modal.confirm('Move the Salik tag?', U.esc(e.message.replace(/^.*SALIK_OFF: /, '')), 'Move the tag'))) throw new Error('The tag was not changed.');
    const r = await API.call('vc_salik_move', { p_vehicle: id, p_tag: patch.salik_tag_id }); if (r.other) V.upsert(r.other);
    const rest = Object.assign({}, patch); delete rest.salik_tag_id;
    return Object.keys(rest).length ? API.call('vc_save_vehicle', { p_id: id, p_data: rest }) : r.vehicle;
  }
}
async function saveVehicle(id, patch, quiet) {
  const v = await saveCall(id, patch);
  App.vehicleChanged(v);
  if (!quiet) Toast.ok(id ? 'Vehicle updated' : 'Vehicle added', `${V.plate(v)} · ${V.title(v)}`);
  return State.byId.get(v.id);
}

/* =====================================================================
   Dashboard
   ===================================================================== */
Views.dashboard = {
  build(el) {
    const all = State.vehicles, act = V.active(), g = gen();
    if (!all.length) {
      el.innerHTML = PCRAed.mark(`<div class="card empty-state"><div class="dz-ico">${icon('car')}</div><h3>No vehicles yet</h3>
        <p>Import the RTA <b>Report Of Vehicles</b> file (my-vehicles.xls) to load the whole fleet in one go, or add vehicles one by one.</p>
        <div class="btn-group">${can('vc.import', 'import') || can('vc.fleet', 'add') ? `${can('vc.import', 'import') ? `<a class="btn btn-primary" href="#/import">${icon('upload')}Import vehicles</a>` : ''}${can('vc.fleet', 'add') ? `<button class="btn" id="dbAdd">${icon('plus')}Add a vehicle</button>` : ''}` : '<span class="muted">Ask an editor to import the fleet.</span>'}</div></div>`);
      const a = $('#dbAdd', el); if (a) a.addEventListener('click', () => Forms.vehicle(null));
      return;
    }
    const by = s => act.filter(v => v.status === s).length;
    const expired = act.filter(v => v.reg_state === 'expired'), due = act.filter(v => v.reg_state === 'due');
    const finesV = act.filter(v => +v.fines_amount > 0), fines = U.sum(finesV, v => +v.fines_amount);
    const woOpen = (State.wos || []).filter(w => WO_STATUS[w.status].active);
    const off = all.filter(v => !v.active);
    const util = act.length ? Math.round(by('rented') / act.length * 100) : 0;
    const noSalik = act.filter(v => !v.salik_tag_id).length, noRate = act.filter(v => !v.rate_daily).length, svc = act.filter(v => v.service_due).length;
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    el.innerHTML = PCRAed.mark(`
      <div class="hero vc-hero">
        <div class="grow"><h2>${greet}, ${U.esc((State.user.full_name || State.user.username).split(' ')[0])}</h2>
          <p>${U.int(act.length)} vehicles in the active fleet · ${U.int(by('available'))} available · ${U.int(by('rented'))} rented (${util}% utilisation) · ${U.int(expired.length + due.length)} registrations need attention.</p></div>
        <div class="btn-group">
          ${can('vc.import', 'import') ? `<a class="btn" href="#/import">${icon('upload')}Import / renew</a>` : ''}${can('vc.workorders', 'add') ? `<button class="btn" id="dbWo">${icon('wrench')}New work order</button>` : ''}
          <a class="btn" href="#/reports">${icon('chart')}Reports</a>
        </div>
      </div>
      <div class="kpis">
        ${this.kpi('t-indigo', 'car', 'Active fleet', U.int(act.length), `${U.int(all.length)} on record · ${U.int(off.length)} off-fleet`, '#/fleet', 'active')}
        ${this.kpi('t-green', 'check', 'Available', U.int(by('available')), `${by('reserved') ? `${by('reserved')} reserved · ` : ''}ready to rent`, '#/fleet', 'available')}
        ${this.kpi('t-blue', 'key', 'Rented', U.int(by('rented')), `<div class="progress" style="margin-top:6px"><span style="width:${util}%"></span></div><small>${util}% of the active fleet</small>`, '#/fleet', 'rented')}
        ${this.kpi('t-amber', 'wrench', 'Off the road', U.int(by('maintenance') + by('accident') + by('confiscated')), `${by('maintenance')} maintenance · ${by('accident')} accident · ${by('confiscated')} confiscated${act.some(V.also) ? ` · also ${act.filter(V.also).length} rented under maintenance` : ''}`, '#/fleet', 'offroad')}
        ${this.kpi('t-rose', 'calendar', 'Registration', U.int(expired.length + due.length), `<span class="chip sm t-rose">${expired.length} expired</span><span class="chip sm t-amber">${due.length} within ${g.reg_alert_days}d</span>`, '#/registrations')}
        ${this.kpi('t-orange', 'receipt', 'Traffic fines', `<small>${g.currency}</small>${U.compact(fines)}`, `${U.plural(finesV.length, 'vehicle')} · ${U.int(U.sum(finesV, v => +v.fines_count))} fines`, '#/registrations', null, 'fines')}
        ${this.kpi('t-violet', 'wrench', 'Service &amp; work orders', U.int(svc), `<span class="chip sm t-rose">${act.filter(v => v.svc.state === 'over').length} overdue</span><span class="chip sm t-amber">${act.filter(v => ['due', 'soon'].includes(v.svc.state)).length} due / soon</span><span class="chip sm t-sky">${woOpen.length} open order${woOpen.length === 1 ? '' : 's'}</span>`, can('vc.maintenance') ? '#/maintenance' : '#/workorders')}
        ${this.kpi('t-teal', 'tag', 'Data gaps', U.int(noSalik + noRate), `${noSalik} without Salik tag (not rentable) · ${noRate} without daily rate`, noSalik ? '#/salik' : '#/rates')}
      </div>
      <div class="grid g-12">
        <div class="card"><div class="card-head"><div><h3>Fleet by status</h3><p>All vehicles on record · click a status to open the list</p></div></div>
          <div class="card-body"><div class="vc-stack" id="dbStack"></div><div class="vc-legend" id="dbLegend"></div>
            <div class="vc-sub-h">Active fleet by model year</div><div class="vc-years" id="dbYears"></div>
            <div class="vc-sub-h">Insurance &amp; finance</div><div class="vc-legend" id="dbIns"></div></div></div>
        <div class="card"><div class="card-head"><div><h3>Needs attention</h3><p>Click an item to open the list</p></div></div>
          <div class="card-body"><div class="attn" id="dbAttn"></div></div></div>
      </div>
      <div class="grid g-3 mt">
        <div class="card"><div class="card-head"><div><h3>Registration expiries</h3><p>Active fleet · next 6 months</p></div></div><div class="card-body"><div class="vc-bars" id="dbReg"></div></div></div>
        <div class="card"><div class="card-head"><div><h3>Fleet by model</h3><p>Active vehicles · top 10</p></div></div><div class="card-body"><div class="vc-hbars" id="dbModels"></div></div></div>
        <div class="card"><div class="card-head"><div><h3>Recent activity</h3><p>Latest changes</p></div><span class="spacer"></span><a class="btn btn-xs" href="#/activity">All</a></div><div class="card-body"><div class="vc-feed" id="dbFeed"><div class="skeleton" style="height:120px"></div></div></div></div>
      </div>`);
    el.querySelectorAll('[data-href]').forEach(c => c.addEventListener('click', () => { if (c.dataset.chip) State.ui.fleet.chip = c.dataset.chip; if (c.dataset.regchip) State.ui.reg.chip = c.dataset.regchip; location.hash = c.dataset.href; if (State.built.fleet && c.dataset.href === '#/fleet') Views.fleet.update($('#view-fleet')); }));
    const wo = $('#dbWo', el); if (wo) wo.addEventListener('click', () => WO.edit(null));
    this.stack(el); this.attn(el, expired, due, finesV, woOpen); this.regBars(el, act); this.models(el, act); this.feed(el);
  },
  kpi(tone, ic, label, value, sub, href, chip, regchip) {
    return `<div class="card kpi ${tone} ${href ? 'click' : ''}" ${href ? `data-href="${href}"` : ''} ${chip ? `data-chip="${chip}"` : ''} ${regchip ? `data-regchip="${regchip}"` : ''}><div class="kpi-top"><span class="kpi-ico">${icon(ic)}</span><span class="kpi-label">${label}</span></div>
      <div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div>`;
  },
  stack(el) {
    const all = State.vehicles, tot = all.length || 1;
    const rows = Object.keys(STATUS).map(s => ({ s, n: all.filter(v => v.status === s).length })).filter(x => x.n);
    $('#dbStack', el).innerHTML = PCRAed.mark(rows.map(x => `<span class="t-${STATUS[x.s].tone}" style="flex:${x.n}" title="${STATUS[x.s].label}: ${x.n}" data-st="${x.s}"></span>`).join(''));
    $('#dbLegend', el).innerHTML = PCRAed.mark(rows.map(x => `<button class="vc-leg t-${STATUS[x.s].tone}" data-st="${x.s}"><i></i>${STATUS[x.s].label}<b>${U.int(x.n)}</b><small>${Math.round(x.n / tot * 100)}%</small></button>`).join(''));
    const act = V.active(), yrs = {};
    act.forEach(v => { const y = v.model_year || '—'; yrs[y] = (yrs[y] || 0) + 1; });
    const ys = Object.entries(yrs).sort((a, b) => String(b[0]).localeCompare(String(a[0]))), ymax = Math.max(1, ...ys.map(x => x[1]));
    $('#dbYears', el).innerHTML = PCRAed.mark(ys.map(([y, n]) => `<div class="vc-year"><b>${n}</b><span style="height:${Math.max(4, n / ymax * 100)}%"></span><small>${y}</small></div>`).join(''));
    const ins = {}; act.forEach(v => { const k = v.insurance_company || 'Not recorded'; ins[k] = (ins[k] || 0) + 1; });
    const fin = {}; act.forEach(v => { if (v.mortgaged_by) fin[v.mortgaged_by] = (fin[v.mortgaged_by] || 0) + 1; });
    $('#dbIns', el).innerHTML = PCRAed.mark(Object.entries(ins).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="vc-leg t-teal"><i></i>${U.esc(U.titleCase(k))}<b>${n}</b></div>`).join('') +
      Object.entries(fin).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="vc-leg t-violet" data-fin="1"><i></i>Mortgaged · ${U.esc(U.titleCase(k))}<b>${n}</b></div>`).join(''));
    $$('[data-fin]', el).forEach(b => b.addEventListener('click', () => { State.ui.reg.chip = 'mortgaged'; location.hash = '#/registrations'; }));
    $$('[data-st]', el).forEach(b => b.addEventListener('click', () => { State.ui.fleet.chip = b.dataset.st; location.hash = '#/fleet'; if (State.built.fleet) Views.fleet.update($('#view-fleet')); }));
  },
  attn(el, expired, due, finesV, woOpen) {
    const act = V.active();
    const items = [
      ['rose', 'calendar', 'Registration expired', 'Renew with RTA, then re-import the file', expired.length, () => { State.ui.reg.chip = 'expired'; location.hash = '#/registrations'; }],
      ['amber', 'clock', `Registration due ≤ ${gen().reg_alert_days} days`, 'Plan the renewal / passing', due.length, () => { State.ui.reg.chip = 'due'; location.hash = '#/registrations'; }],
      ['orange', 'receipt', 'Vehicles with traffic fines', `${gen().currency} ${U.money(U.sum(finesV, v => +v.fines_amount))}`, finesV.length, () => { State.ui.reg.chip = 'fines'; location.hash = '#/registrations'; }],
      ['violet', 'wrench', 'Service due', 'Overdue, due now or within ' + U.int(gen().service_alert_km) + ' km', act.filter(v => v.service_due).length, () => { if (can('vc.maintenance')) { State.ui.maint = Object.assign(State.ui.maint || {}, { tab: 'cars', chip: 'attention' }); location.hash = '#/maintenance'; } else { State.ui.fleet.chip = 'service'; location.hash = '#/fleet'; } }],
      ['amber', 'wrench', 'Open work orders', `${woOpen.filter(w => w.due_on && V.daysTo(w.due_on) < 0).length} past due date`, woOpen.length, () => { State.ui.wo.chip = 'active'; location.hash = '#/workorders'; }],
      ['rose', 'tag', 'No Salik tag', 'Cannot be rented — add the tag', act.filter(v => !v.salik_tag_id).length, () => { State.ui.salik.chip = 'missing'; location.hash = '#/salik'; }],
      ['teal', 'coins', 'No rental rates', 'Set daily / weekly / monthly rates', act.filter(v => !v.rate_daily && !v.rate_weekly && !v.rate_monthly).length, () => { location.hash = '#/rates'; }],
      ['slate', 'shield', 'Mortgaged vehicles', 'Financed through a bank / dealer', act.filter(v => v.mortgaged_by).length, () => { State.ui.reg.chip = 'mortgaged'; location.hash = '#/registrations'; }]
    ];
    const box = $('#dbAttn', el);
    box.innerHTML = PCRAed.mark(items.map(([t, ic, l, h, n], i) => `<div class="attn-item t-${t}" data-i="${i}" style="${n ? '' : 'opacity:.5'}"><span class="ico">${icon(ic)}</span><div class="grow"><b>${l}</b><small>${U.esc(h)}</small></div><span class="count">${U.int(n)}</span></div>`).join(''));
    $$('[data-i]', box).forEach(a => a.addEventListener('click', () => { items[+a.dataset.i][5](); if (State.view && State.built[State.view] && Views[State.view].update) Views[State.view].update($('#view-' + State.view)); }));
  },
  regBars(el, act) {
    const months = [];
    const t = new Date(); for (let i = 0; i < 6; i++) { const d = new Date(t.getFullYear(), t.getMonth() + i, 1); months.push(`${d.getFullYear()}-${U.pad(d.getMonth() + 1)}`); }
    const expired = act.filter(v => v.reg_state === 'expired').length;
    const rows = [{ k: 'expired', l: 'Expired', n: expired, tone: 'rose' }].concat(months.map(m => ({ k: m, l: U.monthLabel(m), n: act.filter(v => U.monthKey(v.reg_expiry_date) === m).length, tone: m === months[0] ? 'amber' : 'indigo' })));
    const max = Math.max(1, ...rows.map(r => r.n));
    $('#dbReg', el).innerHTML = PCRAed.mark(rows.map(r => `<div class="vc-bar t-${r.tone}" title="${r.l}: ${r.n}"><b>${r.n || ''}</b><span style="height:${Math.max(2, r.n / max * 100)}%"></span><small>${r.l}</small></div>`).join(''));
  },
  models(el, act) {
    const g = {};
    act.forEach(v => { const k = V.name(v); (g[k] = g[k] || { n: 0, r: 0 }); g[k].n++; if (v.status === 'rented') g[k].r++; });
    const rows = Object.entries(g).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
    const max = Math.max(1, ...rows.map(r => r[1].n));
    $('#dbModels', el).innerHTML = PCRAed.mark(rows.map(([k, x]) => `<div class="vc-hbar" data-model="${U.esc(k)}" title="${x.r} of ${x.n} rented"><span class="lbl">${U.esc(k)}</span><span class="bar"><i style="width:${x.n / max * 100}%"></i><i class="r" style="width:${x.r / max * 100}%"></i></span><b>${x.n}</b></div>`).join(''));
    $$('[data-model]', el).forEach(b => b.addEventListener('click', () => { State.ui.fleet.chip = 'active'; State.ui.fleet.q = b.dataset.model; location.hash = '#/fleet'; if (State.built.fleet) Views.fleet.update($('#view-fleet')); }));
  },
  async feed(el) {
    try {
      const pre = State.feedP; State.feedP = null;
      const ev = await (pre || API.call('vc_recent_events', { p_limit: 12 }));
      const box = $('#dbFeed', el); if (!box) return;
      box.innerHTML = PCRAed.mark(ev.length ? ev.map(e => `<a class="vc-feed-item" href="#" data-open-vehicle="${e.vehicle_id}"><span class="dot t-${Hist.tone(e.kind)}"></span><div><b>${U.esc([e.plate_code, e.plate_no].filter(Boolean).join(' ') || '—')}</b> <span class="muted">${U.esc([e.make, e.model].filter(Boolean).join(' '))}</span><small>${U.esc(e.summary || '')}</small></div><time>${R.ago(e.at)}</time></a>`).join('') : '<p class="muted small">No changes yet.</p>');
    } catch (e) { const box = $('#dbFeed', el); if (box) box.innerHTML = PCRAed.mark(`<p class="muted small">${U.esc(e.message)}</p>`); }
  }
};

/* =====================================================================
   Vehicles (fleet list)
   ===================================================================== */
const FleetCols = {
  plate: { key: 'plate', label: 'Plate', get: v => v.plate, html: R.plate, sortGet: v => (v.plate_code || '') + String(v.plate_no || '').padStart(8, '0'), xlabel: 'Plate' },
  vehicle: { key: 'name', label: 'Vehicle', get: v => V.title(v), html: R.vehicle, xlabel: 'Vehicle' },
  chassis: { key: 'chassis_no', label: 'Chassis No', hidden: true },
  make: { key: 'make', label: 'Make', hidden: true },
  model: { key: 'model', label: 'Model', hidden: true },
  year: { key: 'model_year', label: 'Year', hidden: true },
  status: { key: 'status', label: 'Status', get: v => V.statusText(v), html: v => `${R.vstatus(v, true)}<span class="cell-sub">${v.booking && v.status_db ? U.esc(V.bookingText(v.booking, true)) : v.status_note ? U.esc(v.status_note) : 'since ' + U.fmtDate(new Date(v.status_since))}</span>`, sortGet: v => Object.keys(STATUS).indexOf(v.status) },
  reg: { key: 'reg_expiry_date', label: 'Registration', get: v => v.reg_expiry_date, html: R.reg, type: 'date', sortGet: v => v.reg_expiry_date || '9999', xlabel: 'Registration expiry' },
  fleetNo: { key: 'fleet_no', label: 'Fleet No', hidden: true },
  salik: { key: 'salik_tag_id', label: 'Salik tag', html: v => v.salik_tag_id ? `<span class="mono small">${U.esc(v.salik_tag_id)}</span>` : '<span class="muted">—</span>' },
  daily: { key: 'rate_daily', label: 'Daily', align: 'right', type: 'num', numeric: true, html: v => R.money(v.rate_daily) },
  weekly: { key: 'rate_weekly', label: 'Weekly', align: 'right', type: 'num', numeric: true, html: v => R.money(v.rate_weekly) },
  monthly: { key: 'rate_monthly', label: 'Monthly', align: 'right', type: 'num', numeric: true, html: v => R.money(v.rate_monthly) },
  odo: { key: 'odometer', label: 'Odometer', align: 'right', numeric: true, html: v => v.odometer ? `<span class="amt">${U.int(v.odometer)}</span>` : '<span class="muted">—</span>', hidden: true },
  service: { key: 'svc', label: 'Service', get: v => v.active ? PCR.Service.text(v.svc) : '', sortGet: v => !v.active || v.svc.left == null ? 9e9 : v.svc.left,
    html: v => !v.active ? '<span class="muted">—</span>' : `${PCR.Service.chip(v.svc)}${v.svc.left != null ? `<span class="cell-sub">${v.svc.left < 0 ? U.int(-v.svc.left) + ' km over' : U.int(v.svc.left) + ' km left'}</span>` : ''}` },
  fines: { key: 'fines_amount', label: 'Fines', align: 'right', type: 'num', numeric: true, sum: true, html: v => +v.fines_amount ? `<span class="amt" style="color:var(--rose)">AED ${U.money(v.fines_amount)}</span><span class="cell-sub">${v.fines_count} fine${v.fines_count === 1 ? '' : 's'}</span>` : '<span class="muted">—</span>' },
  location: { key: 'location', label: 'Location', hidden: true },
  mortgage: { key: 'mortgaged_by', label: 'Mortgaged by', hidden: true },
  insurance: { key: 'insurance_company', label: 'Insurance', hidden: true },
  // v96: the registration card right from the list — Download, or "Missing" (same as the Registration section)
  cards: { key: 'card', label: 'Cards', get: v => v.card ? 'Yes · exp ' + (U.fmtDate(v.card.expiry_date) || '') : 'Missing', xlabel: 'Registration card',
    sortGet: v => v.card ? v.card.expiry_date || '9999' : '',
    html: v => v.card ? Reg.cardCell(v) : '<span class="chip sm t-rose plain vc-cardmiss" title="No registration card uploaded — add it in Registration">Missing</span>' },
  wo: { key: 'wo_open', label: 'WO', align: 'right', numeric: true, html: v => v.wo_open ? `<span class="chip sm t-amber">${v.wo_open} open</span>` : '<span class="muted">—</span>', xlabel: 'Open work orders' }
};

Views.fleet = {
  chips() {
    const all = State.vehicles, act = V.active(), n = s => all.filter(v => V.is(v, s)).length;
    const c = [['active', 'Active fleet', act.length, 'indigo']];
    Object.keys(STATUS).forEach(s => { const k = n(s); if (k) c.push([s, STATUS[s].label, k, STATUS[s].tone]); });
    c.push(['offroad', 'Off the road', act.filter(v => ['maintenance', 'accident', 'confiscated'].includes(v.status)).length, 'amber']);
    c.push(['service', 'Service due', act.filter(v => v.service_due).length, 'violet']);
    c.push(['all', 'All on record', all.length, 'slate']);
    return c;
  },
  build(el) {
    el.innerHTML = PCRAed.mark(`<div class="filter-chips" id="flChips"></div>
      <div class="filters">
        <label>${icon('filter')}Filter</label>
        <select class="select input-sm" id="flMake"><option value="">Any make / model</option></select>
        <select class="select input-sm" id="flReg"><option value="">Registration: any</option><option value="expired">Expired</option><option value="due">Due ≤ ${gen().reg_alert_days} days</option><option value="ok">Valid</option><option value="none">No expiry date</option></select>
        <select class="select input-sm" id="flCard"><option value="">Card: any</option><option value="with">With card</option><option value="without">Without card</option><option value="old">Card older than the registration</option></select>
        <select class="select input-sm" id="flExtra"><option value="">More: any</option><option value="nosalik">No Salik tag</option><option value="norate">No daily rate</option><option value="fines">Has traffic fines</option><option value="mortgaged">Mortgaged</option><option value="wo">Has open work order</option></select>
        <select class="select input-sm" id="flLoc"><option value="">Any location</option></select>
      </div><div id="flTable"></div>`);
    $('#flChips', el).addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { State.ui.fleet.chip = c.dataset.chip; this.update(el); } });
    [['#flMake', 'make'], ['#flReg', 'reg'], ['#flCard', 'card'], ['#flExtra', 'extra'], ['#flLoc', 'loc']].forEach(([s, k]) => $(s, el).addEventListener('change', e => { State.ui.fleet[k] = e.target.value; this.update(el); }));
    const C = FleetCols;
    State.tables.fleet = new DataTable($('#flTable', el), {
      selectable: canEdit(), title: 'Vehicles', exportName: 'vehicles', rowKey: v => v.id, sort: { key: 'plate', dir: 'asc' },
      columns: [C.plate, C.vehicle, C.chassis, C.make, C.model, C.year, C.status, C.reg, C.service, C.cards, C.fleetNo, C.salik, C.daily, C.weekly, C.monthly, C.odo, C.fines, C.location, C.mortgage, C.insurance, C.wo],
      toolbar: `<div class="dd" data-dd><button class="btn btn-sm">${icon('csv')}Update CSV</button><div class="dd-menu">
          <button data-act="csv-filtered">${icon('download')}These vehicles → quick-update CSV</button><button data-act="csv-blank">${icon('doc')}Blank template (new cars)</button>
          ${canEdit() ? `<hr><button data-act="go-import">${icon('upload')}Upload a filled CSV…</button>` : ''}</div></div>`,
      bulk: canEdit() ? `${can('vc.fleet', 'edit') ? `<button class="btn btn-xs btn-primary" data-bulk="status">${icon('flag')}Change status</button>` : ''}${can('vc.workorders', 'add') ? `<button class="btn btn-xs" data-bulk="wo">${icon('wrench')}Work order</button>` : ''}` : '',
      onRowClick: v => Drawer.open(v.id)
    });
    Reg.bindCells($('#flTable', el));   // v96: Cards column → download without opening the vehicle
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-act]');
      if (a) { $$('.dd.open').forEach(d => d.classList.remove('open')); if (a.dataset.act === 'csv-filtered') Csv.download(State.tables.fleet.view, 'vehicles_update'); if (a.dataset.act === 'csv-blank') Csv.download([], 'vehicles_template'); if (a.dataset.act === 'go-import') location.hash = '#/import'; }
      const b = e.target.closest('[data-bulk]');
      if (b) { const rows = State.tables.fleet.selectedRows(); if (!rows.length) return; if (b.dataset.bulk === 'status') Forms.status(rows); else WO.edit(null, rows[0].id); }
    });
  },
  filtered() {
    const f = State.ui.fleet;
    let rows = State.vehicles;
    const chip = f.chip || 'active';
    if (chip === 'active') rows = rows.filter(v => v.active);
    else if (chip === 'offroad') rows = rows.filter(v => v.active && ['maintenance', 'accident', 'confiscated'].includes(v.status));
    else if (chip === 'service') rows = rows.filter(v => v.service_due);
    else if (chip !== 'all') rows = rows.filter(v => V.is(v, chip));
    if (f.make) rows = rows.filter(v => V.name(v) === f.make);
    if (f.reg) rows = rows.filter(v => (f.reg === 'none' ? !v.reg_expiry_date : v.reg_state === f.reg));
    if (f.loc) rows = rows.filter(v => (v.location || '') === f.loc);
    // v106: registration card uploaded or not; a stored card that expires before the registration (the newer card is missing)
    if (f.card === 'with') rows = rows.filter(v => v.card);
    if (f.card === 'without') rows = rows.filter(v => !v.card);
    if (f.card === 'old') rows = rows.filter(v => v.card && v.card.expiry_date && v.reg_expiry_date && U.isoDate(v.card.expiry_date) < U.isoDate(v.reg_expiry_date));
    if (f.extra === 'nosalik') rows = rows.filter(v => !v.salik_tag_id);
    if (f.extra === 'norate') rows = rows.filter(v => !v.rate_daily);
    if (f.extra === 'fines') rows = rows.filter(v => +v.fines_amount > 0);
    if (f.extra === 'mortgaged') rows = rows.filter(v => v.mortgaged_by);
    if (f.extra === 'wo') rows = rows.filter(v => v.wo_open > 0);
    return rows;
  },
  update(el) {
    const f = State.ui.fleet;
    $('#flChips', el).innerHTML = PCRAed.mark(this.chips().map(([k, l, n, t]) => `<button class="fchip ${f.chip === k ? 'active' : ''}" data-chip="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(n)}</i></button>`).join(''));
    const models = [...new Set(State.vehicles.map(V.name))].sort();
    const ms = $('#flMake', el); ms.innerHTML = PCRAed.mark('<option value="">Any make / model</option>' + models.map(m => `<option ${m === f.make ? 'selected' : ''}>${U.esc(m)}</option>`).join(''));
    const locs = [...new Set(State.vehicles.map(v => v.location).filter(Boolean))].sort();
    const ls = $('#flLoc', el); ls.innerHTML = PCRAed.mark('<option value="">Any location</option>' + locs.map(m => `<option ${m === f.loc ? 'selected' : ''}>${U.esc(m)}</option>`).join('')); ls.hidden = !locs.length;
    $('#flReg', el).value = f.reg || ''; $('#flExtra', el).value = f.extra || ''; $('#flCard', el).value = f.card || '';
    const t = State.tables.fleet;
    if (f.q) { const s = t.el.querySelector('.dt-search input'); s.value = f.q; t.q = f.q.toLowerCase(); f.q = ''; }
    const chip = this.chips().find(c => c[0] === f.chip);
    t.o.title = 'Vehicles - ' + (chip ? chip[1] : 'list');
    t.setRows(this.filtered());
  }
};

/* =====================================================================
   Quick-update CSV — download (template or current vehicles) and parse
   ===================================================================== */
const Csv = {
  // columns of the quick-update file (key column first)
  keys: ['chassis_no', 'plate_no', 'plate_code', 'plate_category', 'emirate', 'fleet_no', 'make', 'model', 'model_year', 'color', 'body_type', 'fuel_type', 'transmission', 'seats',
    'status', 'status_note', 'location', 'reg_issue_date', 'reg_expiry_date', 'insurance_company', 'insurance_policy_no', 'insurance_expiry', 'mortgaged_by',
    'salik_tag_id', 'salik_account_no', 'salik_tag_date', 'rate_daily', 'rate_weekly', 'rate_monthly', 'deposit_amount', 'km_limit_daily', 'km_limit_monthly', 'extra_km_rate', 'insurance_excess',
    'odometer', 'odometer_date', 'last_service_date', 'last_service_km', 'service_interval_km', 'next_service_km', 'next_service_date',
    'purchase_date', 'purchase_price', 'supplier', 'sale_date', 'sale_price', 'buyer', 'notes'],
  cell(v) { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; },
  value(f, v) {
    if (v == null || v === '') return '';
    if (f.k === 'status') return STATUS[v] ? STATUS[v].label : v;
    if (f.t === 'date') return U.isoDate(v) || '';
    return v;
  },
  download(rows, name) {
    const head = Csv.keys.map(k => FIELD[k].l);
    const lines = [head.map(Csv.cell).join(',')].concat(rows.map(v => Csv.keys.map(k => Csv.cell(Csv.value(FIELD[k], v[k]))).join(',')));
    if (!rows.length) lines.push(Csv.keys.map(k => k === 'status' ? 'Available' : '').join(','));
    Exporter.download(new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), `${name}_${U.todayISO()}.csv`);
    Toast.ok(rows.length ? `CSV with ${U.plural(rows.length, 'vehicle')} downloaded` : 'Blank template downloaded', 'Edit it in Excel, keep the header row, save as CSV and upload it in Import & update.');
  },
  norm(h) { return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, ''); },
  /** header text → field key (accepts our labels, the keys, and a few common names) */
  headerMap() {
    if (Csv._hm) return Csv._hm;
    const m = {};
    FIELDS.forEach(f => { m[Csv.norm(f.l)] = f.k; m[Csv.norm(f.k)] = f.k; });
    Object.assign(m, { chassis: 'chassis_no', chassisnumber: 'chassis_no', vin: 'chassis_no', plate: 'plate_no', platenumber: 'plate_no', code: 'plate_code', year: 'model_year', makeyear: 'model_year',
      colour: 'color', salik: 'salik_tag_id', saliktag: 'salik_tag_id', salikid: 'salik_tag_id', tagid: 'salik_tag_id', daily: 'rate_daily', weekly: 'rate_weekly', monthly: 'rate_monthly',
      dailyrate: 'rate_daily', weeklyrate: 'rate_weekly', monthlyrate: 'rate_monthly', expirydate: 'reg_expiry_date', registrationexpirydate: 'reg_expiry_date', issuedate: 'reg_issue_date',
      km: 'odometer', mileage: 'odometer', fleetnumber: 'fleet_no', mortgagedby: 'mortgaged_by', insuranceco: 'insurance_company', finesamount: 'fines_amount', nooffines: 'fines_count' });
    return (Csv._hm = m);
  },
  statusKey(s) {
    if (s == null || s === '') return null;
    const n = Csv.norm(s);
    const hit = Object.keys(STATUS).find(k => Csv.norm(k) === n || Csv.norm(STATUS[k].label) === n);
    if (hit) return hit;
    if (/maint|service|garage|workshop/.test(n)) return 'maintenance';
    if (/hire|rent|out/.test(n)) return 'rented';
    if (/impound|police|seiz|confisc/.test(n)) return 'confiscated';
    if (/loss|writ/.test(n)) return 'total_loss';
    return undefined;
  },
  /** rows (array of arrays, first = header) → {rows, unknown, errors} */
  parse(aoa) {
    const hm = Csv.headerMap();
    const hi = aoa.findIndex(r => r.some(c => hm[Csv.norm(c)] === 'chassis_no' || hm[Csv.norm(c)] === 'plate_no'));
    if (hi < 0) throw new Error('No "Chassis No" or "Plate No" column found. Use the quick-update template (Vehicles → Update CSV).');
    const head = aoa[hi].map(h => hm[Csv.norm(h)] || null);
    const unknown = aoa[hi].filter((h, i) => String(h).trim() && !head[i]);
    const rows = [], errors = [];
    aoa.slice(hi + 1).forEach((r, i) => {
      if (!r.some(c => String(c == null ? '' : c).trim())) return;
      const o = {};
      head.forEach((k, j) => {
        if (!k) return; let v = r[j]; if (v == null || String(v).trim() === '') return;
        const f = FIELD[k];
        if (f.t === 'date') { const d = U.isoDate(v); if (!d) { errors.push({ row: hi + i + 2, error: `${f.l}: "${v}" is not a date` }); return; } v = d; }
        else if (f.t === 'num' || f.t === 'int') { const n = U.num(v); if (n == null) { errors.push({ row: hi + i + 2, error: `${f.l}: "${v}" is not a number` }); return; } v = f.t === 'int' ? Math.round(n) : U.r2(n); }
        else if (k === 'status') { const s = Csv.statusKey(v); if (!s) { errors.push({ row: hi + i + 2, error: `Status "${v}" is not known` }); return; } v = s; }
        else v = U.clean(v);
        o[k] = v;
      });
      if (o.chassis_no) o.chassis_no = String(o.chassis_no).toUpperCase().replace(/\s+/g, '');
      if (Object.keys(o).length) { o._row = hi + i + 2; rows.push(o); }
    });
    return { rows, unknown, errors };
  }
};

/* =====================================================================
   Vehicle panel (side drawer)
   ===================================================================== */
const Hist = {
  tone(kind) { return { reservation: 'violet', rental: 'blue', return: 'green', exchange: 'orange', created: 'green', status: 'indigo', registration: 'teal', import: 'violet', work_order: 'amber', service_forecast: 'orange', note: 'sky', updated: 'slate' }[kind] || 'slate'; },
  label(kind) { return { reservation: 'Reservation', rental: 'Rental', return: 'Returned', exchange: 'Vehicle exchange', created: 'Added', status: 'Status', registration: 'Registration', import: 'Import', work_order: 'Work order', service_forecast: 'Service forecast', note: 'Note', updated: 'Updated' }[kind] || kind; },
  fmt(k, v) {
    const f = FIELD[k];
    if (v == null || v === '') return '—';
    if (k === 'status') return STATUS[v] ? STATUS[v].label : v;
    if (k === 'reg_passing') return PASSING[v] ? PASSING[v].label : v;
    if (k === 'reg_remark_tag') return REMARKS[v] ? REMARKS[v].label : v;
    if (k === 'card') return 'card #' + v;
    if (f && f.t === 'date') return U.fmtDate(v);
    if (f && f.t === 'num') return U.money(v);
    if (/_at$|status_since/.test(k)) return U.fmtTS(v);
    return String(v);
  },
  changes(ch) {
    const NAMES = { reg_passing: 'Passing', reg_remark_tag: 'Quick remark', reg_remark: 'Remark', card: 'Registration card' };
    const keys = Object.keys(ch || {}).filter(k => Array.isArray(ch[k]));
    if (!keys.length) return '';
    return `<div class="vc-changes">${keys.map(k => `<div><span>${U.esc(FIELD[k] ? FIELD[k].l : NAMES[k] || k.replace(/_/g, ' '))}</span><s>${U.esc(Hist.fmt(k, ch[k][0]))}</s>${icon('arrow-right')}<b>${U.esc(Hist.fmt(k, ch[k][1]))}</b></div>`).join('')}</div>`;
  }
};

/* v116: side panel for work orders, mileage and messages — the drawer of the other modules (head, chips, tabs, sections, foot).
   It opens over the vehicle panel, which is still there when it is closed. */
const Side = {
  open({ title, sub = '', chips = '', ico = 'wrench', tone = '', tabs = null, tab = null, body = '', foot = '', wide = false, onOpen, onClose }) {
    let sc = $('#vcSideScrim'), dr = $('#vcSide');
    if (!dr) {
      sc = document.createElement('div'); sc.className = 'scrim vc-side-scrim'; sc.id = 'vcSideScrim'; sc.hidden = true;
      dr = document.createElement('aside'); dr.className = 'drawer vc-side'; dr.id = 'vcSide'; document.body.append(sc, dr);
      sc.addEventListener('mousedown', () => Side.leave());
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && Side.isOpen() && $('#modalWrap').hidden) { e.preventDefault(); e.stopImmediatePropagation(); Side.leave(); } }, true);
    } else { const fresh = dr.cloneNode(false); dr.replaceWith(fresh); dr = fresh; }   // a clean panel each time: no listeners of the one before
    Side.dirty = false; Side._onClose = onClose || null;
    dr.classList.toggle('wide', !!wide); dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-label', String(title).replace(/<[^>]+>/g, ''));
    dr.innerHTML = PCRAed.mark(`<div class="dr-head"><button class="icon-btn ghost close" data-close title="Close">${icon('x')}</button><div class="dr-id"><span class="avatar vc-av ${tone ? 't-' + tone : ''}">${icon(ico)}</span><div style="min-width:0"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div></div>${chips ? `<div class="dr-chips">${chips}</div>` : ''}</div>
      ${tabs ? `<div class="dr-tabs">${tabs.map(([k, l, n]) => `<button type="button" data-side="${k}">${l}${n ? `<i>${n}</i>` : ''}</button>`).join('')}</div>` : ''}<div class="dr-body">${body}</div>${foot ? `<div class="vc-foot">${foot}</div>` : ''}`);
    sc.hidden = false; requestAnimationFrame(() => dr.classList.add('open'));
    dr.addEventListener('click', e => { if (e.target.closest('[data-close]')) return Side.leave(); const t = e.target.closest('[data-side]'); if (t) Side.tab(t.dataset.side); });
    dr.addEventListener('input', () => { Side.dirty = true; });
    if (tabs) Side.tab(tab && tabs.some(t => t[0] === tab) ? tab : tabs[0][0]);
    if (onOpen) onOpen(dr);
    return dr;
  },
  tab(k) { const d = $('#vcSide'); $$('[data-side]', d).forEach(b => b.classList.toggle('on', b.dataset.side === k)); $$('[data-pane]', d).forEach(x => { x.hidden = x.dataset.pane !== k; }); $('.dr-body', d).scrollTop = 0; },
  isOpen() { const d = $('#vcSide'); return !!d && d.classList.contains('open'); },
  /** closed by the user: typed text is not thrown away without asking */
  async leave() { if (Side.dirty && !(await Modal.confirm('Close without saving?', 'What you typed is not saved yet.', 'Close', true))) return; Side.close(); },
  close() { const d = $('#vcSide'); if (!d) return; d.classList.remove('open'); $('#vcSideScrim').hidden = true; Side.dirty = false; const f = Side._onClose; Side._onClose = null; if (f) f(); }
};

const Drawer = {
  /** v124: Overview — the day the service is expected, by the driving of the customer who has the car */
  svcAhead(v) {
    const M = global.VCMaint, f = M && M.fc && v.active && v.next_service_km ? M.fc(v) : null; if (!f || !f.due) return '';
    const h = M.holder(v), d = M.fcDays(f), who = f.by === 'car' ? `average of the car, ${U.int(Math.round(f.rate))} km a day` : `${h.name || 'customer'}${h.ref ? ` · ${h.ref}` : ''} · ${U.int(Math.round(f.rate))} km a day${f.by === 'prev' ? ' (with the car before)' : ''}`;
    return `<small class="muted" style="display:block">expected <b>${U.fmtDate(f.iso)}</b>${d >= 0 ? ` (in ${U.plural(d, 'day')})` : ''} · ${U.esc(who)}</small>`;
  },
  id: null, tab: 'overview', events: null,
  open(id, tab) {
    const v = State.byId.get(+id);
    if (!v) return Toast.warn('Vehicle not found');
    if (this.id !== v.id) { this.tab = 'overview'; this.events = null; }
    if (tab) this.tab = tab;
    this.id = v.id;
    this.render();
    $('#scrim').hidden = false;
    requestAnimationFrame(() => $('#drawer').classList.add('open'));
    $('#drawer').setAttribute('aria-hidden', 'false');
    this.loadEvents();
  },
  close() { if (Side.isOpen()) return; $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#scrim').hidden = true; this.id = null; },
  async loadEvents() {
    const id = this.id;
    try { const ev = await API.call('vc_history', { p_id: id }); if (id === this.id) { this.events = ev || []; if (this.tab === 'history' || this.tab === 'overview') this.render(); } }
    catch (e) { this.events = []; }
  },
  render() {
    const v = State.byId.get(this.id);
    if (!v) return this.close();
    const d = $('#drawer'), wos = (State.wos || []).filter(w => w.vehicle_id === v.id);
    const tabs = [['overview', 'Overview'], ['registration', 'Registration'], ['rates', 'Rates'], ['salik', 'Salik'], ['service', 'Service'], ...(can('vc.deals') ? [['deals', 'Purchase & sale']] : []), ['workorders', 'Work orders', wos.length], ['details', 'All details'], ['history', 'History', this.events ? this.events.length : '']];
    const st = STATUS[v.status] || { tone: 'slate', icon: 'car' };
    d.innerHTML = PCRAed.mark(`
      <div class="dr-head">
        <button class="icon-btn ghost close" id="drClose">${icon('x')}</button>
        <div class="dr-id"><span class="avatar vc-av t-${st.tone}">${icon('car')}</span>
          <div><h2>${U.esc(V.title(v))}</h2><p>${R.plate(v)}<span class="mono">${U.esc(v.chassis_no)}</span>${v.fleet_no ? `<span class="tag">Fleet ${U.esc(v.fleet_no)}</span>` : ''}</p></div></div>
        <div class="dr-chips">${R.vstatus(v)}${this.regChip(v)}${+v.fines_amount ? `<span class="chip t-orange">Fines AED ${U.money(v.fines_amount)}</span>` : ''}${v.mortgaged_by ? `<span class="chip t-slate">Mortgaged</span>` : ''}${v.wo_open ? `<span class="chip t-amber">${v.wo_open} open work order${v.wo_open > 1 ? 's' : ''}</span>` : ''}${v.active && v.svc.state !== 'ok' ? PCR.Service.chip(v.svc, true).replace('chip sm', 'chip') : ''}</div>
        <div class="dr-actions">
          ${can('ra.reservations', 'add') ? ((v.status_db || v.status) === 'available' && v.salik_tag_id
            ? `<a class="btn btn-sm btn-primary" id="drReserve" href="../rentals/#/reservations/new/vehicle/${v.id}" title="Open a new reservation with this vehicle chosen">${icon('calendar')}Create reservation</a>`
            : `<button class="btn btn-sm" disabled title="${(v.status_db || v.status) === 'available' ? 'Salik Tag Missing — add the Salik tag number first' : `Only Available vehicles can be reserved — this one is ${U.esc((STATUS[v.status] || {}).label || v.status)}`}">${icon('calendar')}Create reservation</button>`) : ''}
          ${can('vc.fleet', 'edit') ? `<button class="btn btn-sm ${can('ra.reservations', 'add') ? '' : 'btn-primary'}" id="drStatus">${icon('flag')}Change status</button>
          ${can('vc.workorders', 'add') ? '' : '<!-- -->'}<button class="btn btn-sm" id="drWo" ${can('vc.workorders', 'add') ? '' : 'hidden'}>${icon('wrench')}New work order</button>
          <button class="btn btn-sm" id="drEdit">${icon('edit')}Edit</button>
          <button class="btn btn-sm" id="drNote">${icon('note')}Note</button>` : ''}
          <div class="dd" data-dd><button class="btn btn-sm">${icon('download')}Report</button><div class="dd-menu">
            ${v.card ? `<button data-carddl="${v.card.id}">${icon('file-check')}Registration card (PDF)</button>` : ''}<button id="drPdf">${icon('pdf')}Vehicle report (PDF)</button><button id="drXls">${icon('xls')}Vehicle report (Excel)</button><button id="drCsv">${icon('csv')}Quick-update CSV row</button></div></div>
          <button class="icon-btn" id="drCopy" title="Copy plate & chassis">${icon('copy')}</button>
        </div>
      </div>
      <div class="dr-tabs">${tabs.map(([id, l, n]) => `<button class="${this.tab === id ? 'on' : ''}" data-tab="${id}">${l}${n !== undefined && n !== '' ? `<i>${n}</i>` : ''}</button>`).join('')}</div>
      <div class="dr-body">${this['tab_' + this.tab](v, wos)}</div>`);
    $('#drClose').addEventListener('click', () => this.close());
    $$('.dr-tabs button', d).forEach(b => b.addEventListener('click', () => { this.tab = b.dataset.tab; this.render(); }));
    if (canEdit()) {
      $('#drStatus').addEventListener('click', () => Forms.status([v]));
      $('#drWo').addEventListener('click', () => WO.edit(null, v.id));
      $('#drEdit').addEventListener('click', () => Forms.vehicle(v));
      $('#drNote').addEventListener('click', () => { this.tab = 'history'; this.render(); setTimeout(() => { const t = $('#hnText'); if (t) t.focus(); }, 30); });
    }
    $('#drPdf').addEventListener('click', () => Reports.vehiclePdf(v));
    const gs = $('[data-gosalik]', d); if (gs) gs.addEventListener('click', () => { this.tab = 'salik'; this.render(); setTimeout(() => { const t = $('[data-k="salik_tag_id"]', $('#drawer')); if (t) t.focus(); }, 30); });
    if (this.tab === 'registration' && global.VCRta) global.VCRta.history(v.id, $('#rxHist', d));
    $('#drXls').addEventListener('click', () => Reports.vehicleXlsx(v));
    $('#drCsv').addEventListener('click', () => Csv.download([v], 'vehicle_' + (v.plate_no || v.chassis_no)));
    $('#drCopy').addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(`${v.plate} · ${V.title(v)} · ${v.chassis_no}`).then(() => Toast.ok('Copied', `${v.plate} · ${v.chassis_no}`)); });
    this.bind(v, d);
  },
  regChip(v) {
    if (v.reg_state === 'expired') return `<span class="chip t-rose">Registration expired ${-v.reg_days}d ago</span>`;
    if (v.reg_state === 'due') return `<span class="chip t-amber">Registration in ${v.reg_days}d</span>`;
    if (v.reg_state === 'ok') return `<span class="chip t-green">Registered to ${U.fmtDate(v.reg_expiry_date)}</span>`;
    if (v.reg_state === 'none') return '<span class="chip t-slate">No registration date</span>';
    return '';
  },
  /** a small form of FIELDS for one tab */
  form(v, keys, id, note) {
    const dis = !canEdit();
    return `<div class="panel"><div class="form-grid vc-form" id="${id}">${keys.map(k => R.input(FIELD[k], v[k], { disabled: dis, prefix: id + '_' })).join('')}</div>
      ${note ? `<p class="small muted mt-sm">${note}</p>` : ''}
      ${dis ? '' : `<div class="btn-group mt-sm"><button class="btn btn-primary btn-sm" data-save="${id}">${icon('check')}Save</button></div>`}</div>`;
  },
  tab_overview(v, wos) {
    const g = gen(), cur = g.currency;
    const last = (this.events || []).slice(0, 4);
    return `
      <div class="money-grid">
        <div class="money"><small>Daily rate</small><b>${v.rate_daily != null ? PCRAed.amt(U.money(v.rate_daily)) : '—'}</b></div>
        <div class="money"><small>Weekly rate</small><b>${v.rate_weekly != null ? PCRAed.amt(U.money(v.rate_weekly)) : '—'}</b>${packNote('week', v)}</div>
        <div class="money"><small>Monthly rate</small><b>${v.rate_monthly != null ? PCRAed.amt(U.money(v.rate_monthly)) : '—'}</b>${packNote('month', v)}</div>
        <div class="money ${+v.fines_amount ? 'hl' : ''}"><small>Traffic fines (${v.fines_count || 0})</small><b>AED ${U.money(v.fines_amount || 0)}</b></div>
        <div class="money"><small>Work-order cost</small><b>${PCRAed.amt(U.money(v.wo_cost || 0))}</b></div>
        <div class="money"><small>Odometer</small><b>${v.odometer ? U.int(v.odometer) + ' km' : '—'}</b></div>
      </div>
      ${v.active && !v.salik_tag_id ? `<div class="notice rose">${icon('tag')}<span><b>Salik Tag Missing</b> — This vehicle cannot be assigned to a rental until its Salik tag number is added.</span>${can('vc.salik', 'edit') ? '<button class="btn btn-xs btn-primary" data-gosalik>Add the tag</button>' : ''}</div>` : ''}
      ${v.off_reason ? `<div class="notice">${icon('flag')}<span><b>${U.esc({ total_loss: 'Total loss' }[v.off_reason] || v.off_reason[0].toUpperCase() + v.off_reason.slice(1))}</b>${v.off_date ? ` · effective ${U.fmtDate(v.off_date)}` : ''}${v.off_ref ? ` · ref. ${U.esc(v.off_ref)}` : ''}</span></div>` : ''}
      ${v.booking && v.status_db ? `<div class="notice">${icon('calendar')}<span><b>Reserved</b> — ${U.esc(V.bookingText(v.booking))} (${U.esc(v.booking.status)}). <a href="../rentals/#/reservations/open/${v.booking.id}" target="_blank" rel="noopener">Open the reservation ↗</a></span></div>` : ''}
      ${!v.status_db && (v.status_note || !['available', 'rented'].includes(v.status)) ? `<div class="notice ${['stolen', 'confiscated', 'total_loss'].includes(v.status) ? 'rose' : ['maintenance', 'accident'].includes(v.status) ? 'amber' : ''}">${icon(STATUS[v.status] ? STATUS[v.status].icon : 'info')}<span><b>${STATUS[v.status] ? STATUS[v.status].label : v.status}</b> since ${U.fmtTS(v.status_since)}${v.status_note ? ' — ' + U.esc(v.status_note) : ''}</span></div>` : ''}
      <div class="panel"><h4>${icon('car')}Vehicle</h4>
        <dl class="kv">
          <dt>Make / model</dt><dd>${U.esc(V.name(v))}${v.model_year ? ` · ${v.model_year}` : ''}${v.color ? ` · ${U.esc(v.color)}` : ''}</dd>
          <dt>Plate</dt><dd>${R.plate(v)} <span class="muted">${U.esc([v.emirate, v.plate_category].filter(Boolean).join(' · '))}</span></dd>
          <dt>Chassis No</dt><dd><span class="copy-line"><span class="mono">${U.esc(v.chassis_no)}</span><button type="button" class="icon-btn ghost copy-btn" data-copy="${U.esc(v.chassis_no)}" title="Copy chassis">${icon('copy')}</button></span></dd>
          ${v.fleet_no ? `<dt>Fleet No</dt><dd>${U.esc(v.fleet_no)}</dd>` : ''}
          ${[v.body_type, v.fuel_type, v.transmission, v.seats ? v.seats + ' seats' : ''].some(Boolean) ? `<dt>Specs</dt><dd>${U.esc([v.body_type, v.fuel_type, v.transmission, v.seats ? v.seats + ' seats' : ''].filter(Boolean).join(' · '))}</dd>` : ''}
          <dt>Status</dt><dd>${R.vstatus(v, true)} <span class="muted">since ${U.fmtTS(v.status_since)}</span></dd>
          ${v.location ? `<dt>Location</dt><dd>${U.esc(v.location)}</dd>` : ''}
          <dt>Registration</dt><dd>${v.reg_expiry_date ? `${U.fmtDate(v.reg_issue_date) || '—'} → <b>${U.fmtDate(v.reg_expiry_date)}</b>` : '—'}</dd>
          <dt>Insurance</dt><dd>${U.esc(v.insurance_company || '—')}${v.insurance_expiry ? ` · to ${U.fmtDate(v.insurance_expiry)}` : ''}</dd>
          ${v.mortgaged_by ? `<dt>Mortgaged by</dt><dd>${U.esc(v.mortgaged_by)}</dd>` : ''}
          <dt>Salik tag</dt><dd>${v.salik_tag_id ? `<span class="copy-line"><span class="mono">${U.esc(v.salik_tag_id)}</span><button type="button" class="icon-btn ghost copy-btn" data-copy="${U.esc(v.salik_tag_id)}" title="Copy Salik tag">${icon('copy')}</button></span>` : '<span class="chip sm t-rose">Missing</span>'}</dd>
          <dt>Next service</dt><dd>${v.next_service_km ? U.int(v.next_service_km) + ' km' : '—'}${v.next_service_date ? ' · ' + U.fmtDate(v.next_service_date) : ''} ${v.active ? PCR.Service.chip(v.svc, true) : ''}${this.svcAhead(v)}</dd>
          <dt>Source</dt><dd class="small muted">${U.esc(v.source || 'manual')} · added ${U.fmtTS(v.created_at)}${v.created_by ? ' by ' + U.esc(v.created_by) : ''} · updated ${U.fmtTS(v.updated_at)}${v.updated_by ? ' by ' + U.esc(v.updated_by) : ''}</dd>
        </dl></div>
      ${v.notes ? `<div class="rm-item"><div class="meta"><span class="tag">Notes</span></div>${U.esc(v.notes)}</div>` : ''}
      <div class="panel"><h4>${icon('wrench')}Work orders<span class="spacer"></span>${can('vc.workorders', 'add') ? `<button class="btn btn-xs" data-newwo>${icon('plus')}New</button>` : ''}</h4>${WO.mini(wos.slice(0, 3))}</div>
      <div class="panel"><h4>${icon('history')}Latest changes<span class="spacer"></span><button class="btn btn-xs" data-tab-go="history">All</button></h4>${this.events === null ? '<div class="skeleton" style="height:50px"></div>' : this.timeline(last)}</div>`;
  },
  tab_registration(v) {
    const d = v.reg_days, ed = Reg.canEdit();
    const cards = Cards.list(v.id), cur = v.card, F = (cur && cur.fields) || {};
    const pass = v.reg_passing || 'auto';
    const passBtns = [['auto', 'Automatic' + (v.passing_auto ? ` (${PASSING[v.passing_auto].short.toLowerCase()})` : '')], ['required', 'Required'], ['not_required', 'Not required'], ['done', 'Done']];
    const kv = (l, x) => x ? `<dt>${l}</dt><dd>${x}</dd>` : '';
    const pi = v.pass_info || {};
    return `<div class="stat-row vc-stats">
        <div class="stat"><small>First registration</small><b>${U.fmtDate(v.reg_issue_date) || '—'}</b><span>${v.pass_info && v.pass_info.n > 0 ? `next: ${v.pass_info.n}${['th', 'st', 'nd', 'rd'][(v.pass_info.n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][v.pass_info.n % 100] || 'th'} renewal` : ''}</span></div>
        <div class="stat"><small>Expiry date</small><b>${U.fmtDate(v.reg_expiry_date) || '—'}</b></div>
        <div class="stat"><small>Days left</small><b style="color:${d == null ? 'inherit' : d < 0 ? 'var(--rose)' : d <= gen().reg_alert_days ? 'var(--amber)' : 'var(--green)'}">${d == null ? '—' : d}</b></div>
      </div>
      <div class="panel" id="drFollow"><h4>${icon('flag')}Passing &amp; remarks<span class="spacer"></span>${v.reg_remark_at ? `<small class="muted">${U.esc(U.fmtTS(v.reg_remark_at))}${v.reg_remark_by ? ' · ' + U.esc(v.reg_remark_by) : ''}</small>` : ''}</h4>
        <div class="rg-follow">
          <div><span class="lbl">Passing</span>
            <div class="seg">${passBtns.map(([k, l]) => `<button type="button" class="${pass === k ? 'on' : ''} ${k !== 'auto' ? 't-' + PASSING[k].tone : ''}" data-fpass="${k}" ${ed ? '' : 'disabled'}>${l}</button>`).join('')}</div>
            <small class="muted">${U.esc(pi.why || '')}${pi.est ? ' — first registration date not known, model year used' : ''}.</small></div>
          <div><span class="lbl">Remark</span>
            <div class="rk-quick">${Object.entries(REMARKS).map(([k, r]) => `<button type="button" class="chip rk t-${r.tone} ${v.reg_remark_tag === k ? 'on' : ''}" data-ftag="${k}" ${ed ? '' : 'disabled'}>${v.reg_remark_tag === k ? icon('check') : ''}${r.label}</button>`).join('')}</div>
            <textarea class="input" id="frRemark" rows="2" maxlength="500" placeholder="${ed ? 'Write your own remark…' : 'No remark'}" ${ed ? '' : 'disabled'}>${U.esc(v.reg_remark || '')}</textarea>
            ${ed ? `<div class="btn-group mt-sm"><button class="btn btn-primary btn-sm" id="frSave">${icon('check')}Save remark</button>${(v.reg_remark_tag || v.reg_remark) ? `<button class="btn btn-sm" id="frClear">Clear</button>` : ''}</div>` : ''}</div>
        </div>
        <p class="small muted mt-sm">When the registration is renewed (RTA file or registration card), passing and remarks are cleared and kept in History.</p></div>
      <div class="panel"><h4>${icon('file-check')}Registration card<span class="spacer"></span>${Reg.canImport() ? `<label class="btn btn-xs" title="Upload a registration card PDF">${icon('upload')}Upload<input type="file" accept="application/pdf,.pdf" id="drCardFile" hidden></label>` : ''}</h4>
        ${Cards.missingSql ? `<div class="notice amber">${icon('alert')}<span>Registration cards need <b>migrations/SQL_011.sql</b> to be run in Supabase.</span></div>`
        : cur ? `<div class="rc-card">
            <div class="rc-top"><span class="rc-ico">${icon('pdf')}</span><div class="grow"><b>Vehicle License · ${U.esc(cur.traffic_plate || V.plate(v))}</b><small>Expires ${U.esc(U.fmtDate(cur.expiry_date) || '—')} · added ${U.esc(U.fmtTS(cur.uploaded_at))}${cur.uploaded_by ? ' by ' + U.esc(cur.uploaded_by) : ''}${cur.size ? ' · ' + Cards.kb(cur.size) + ' stored' : ''}</small></div>
              <button class="btn btn-sm" data-cardopen="${cur.id}">${icon('eye')}Open</button><button class="btn btn-sm btn-primary" data-carddl="${cur.id}">${icon('download')}Download</button></div>
            <dl class="kv rc-kv">
              ${kv('Plate', `${U.esc(cur.traffic_plate || '')}${F.emirate ? ' · ' + U.esc(F.emirate) : ''}${F.category ? ' · ' + U.esc(F.category) : ''}`)}
              ${kv('Registration', `${U.esc(U.fmtDate(F.reg_date) || '—')} → <b>${U.esc(U.fmtDate(cur.expiry_date) || '—')}</b>`)}
              ${kv('Insurance', `${U.esc(F.insurer || F.insurer_ar || '—')}${F.insurance_type ? ' · ' + U.esc(F.insurance_type) : ''}${cur.insurance_expiry ? ' · to ' + U.esc(U.fmtDate(cur.insurance_expiry)) : ''}`)}
              ${kv('Policy No', cur.policy_no ? `<span class="mono">${U.esc(cur.policy_no)}</span>` : '')}
              ${kv('Mortgage', F.mortgage_by ? U.esc(F.mortgage_by) : '')}
              ${kv('Owner', U.esc(F.owner || ''))}${kv('T.C. No', F.tc_no ? `<span class="mono">${U.esc(F.tc_no)}</span>` : '')}
              ${kv('Vehicle', U.esc([F.vehicle_type, F.model_year, F.color, F.vehicle_class, F.origin].filter(Boolean).join(' · ')))}
              ${kv('Engine No', F.engine_no ? `<span class="mono">${U.esc(F.engine_no)}</span>` : '')}${kv('Chassis No', F.chassis_no ? `<span class="mono">${U.esc(F.chassis_no)}</span>` : '')}
              ${kv('Weight', U.esc([F.empty_weight ? 'empty ' + F.empty_weight : '', F.gvw ? 'GVW ' + F.gvw : '', F.passengers ? F.passengers + ' passengers' : ''].filter(Boolean).join(' · ')))}
            </dl>
            ${cards.length > 1 ? `<div class="rc-old"><span class="lbl">Earlier cards</span>${cards.filter(c => c.id !== cur.id).map(c => `<div class="rc-row"><span>${icon('pdf')}Expires ${U.esc(U.fmtDate(c.expiry_date) || '—')}<small> · added ${U.esc(U.fmtDate(c.uploaded_at))}</small></span><button class="btn btn-xs" data-carddl="${c.id}">${icon('download')}</button>${can('vc.registrations', 'delete') ? `<button class="btn btn-xs" data-carddel="${c.id}" title="Delete this card">${icon('trash')}</button>` : ''}</div>`).join('')}</div>` : ''}
            ${can('vc.registrations', 'delete') ? `<div class="mt-sm"><button class="btn btn-xs btn-ghost" data-carddel="${cur.id}">${icon('trash')}Delete this card</button></div>` : ''}
          </div>`
        : `<p class="muted small">No registration card yet. Upload the RTA registration cards PDF in <a href="#/import">Import &amp; update</a>${Reg.canImport() ? ' or use Upload here' : ''}.</p>`}
      </div>
      <div class="panel"><h4>${icon('history')}Registration history</h4><div id="rxHist">${Skel.lines(1, 34)}</div></div>
      ${this.form(v, ['reg_issue_date', 'reg_expiry_date', 'insurance_company', 'insurance_policy_no', 'insurance_expiry', 'mortgaged_by', 'fines_amount', 'fines_count'], 'fReg',
        'Re-importing the RTA vehicles file renews these dates automatically (and the fines, when that option is on). Fines last refreshed: ' + (v.fines_updated_at ? U.fmtTS(v.fines_updated_at) : 'never') + '.')}`;
  },
  tab_rates(v) {
    const same = State.vehicles.filter(x => x.id !== v.id && V.name(x) === V.name(v) && x.active);
    return `${this.form(v, ['rate_daily', 'rate_weekly', 'rate_monthly', 'deposit_amount', 'km_limit_daily', 'km_limit_monthly', 'extra_km_rate', 'insurance_excess'], 'fRates', 'Insurance excess: leave empty for the standard amount (AED 1,500 + VAT, set in Rentals → Settings). It is printed on the rental agreement.')}
      ${canEdit() && same.length ? `<div class="notice">${icon('info')}<span>${U.plural(same.length, 'other active vehicle')} of this model (${U.esc(V.name(v))}). <a href="#/rates">Set rates per model</a> to update them all at once.</span></div>` : ''}`;
  },
  tab_salik(v) {
    return (v.active && !v.salik_tag_id ? `<div class="notice rose">${icon('tag')}<span><b>Salik Tag Missing</b> — This vehicle cannot be assigned to a rental until its Salik tag number is added.</span></div>` : '') + this.form(v, ['salik_tag_id', 'salik_account_no', 'salik_tag_date', 'salik_notes'], 'fSalik', 'Each Salik tag ID can belong to one vehicle only.');
  },
  tab_service(v) {
    const own = this.form(v, ['purchase_date', 'purchase_price', 'supplier', 'sale_date', 'sale_price', 'buyer'], 'fOwn');
    if (global.VCMaint && can('vc.maintenance')) { setTimeout(() => global.VCMaint.profile(v.id), 0); return `<div id="mtProfile">${global.VCMaint.head(v)}${Skel ? Skel.table(4) : ''}</div>${own}`; }
    return `${this.form(v, ['odometer', 'odometer_date', 'last_service_date', 'last_service_km', 'service_interval_km', 'next_service_km', 'next_service_date'], 'fSvc')}${own}`;
  },
  /** v134: purchase invoices and money received (deals.js) */
  tab_deals(v) { setTimeout(() => global.VCDeals && global.VCDeals.list(v.id, $('#dlList')), 0); return `<div id="dlList" class="dl-pane">${Skel ? Skel.table(3) : ''}</div>`; },
  tab_workorders(v, wos) {
    return `${can('vc.workorders', 'add') ? `<div><button class="btn btn-sm btn-primary" data-newwo>${icon('plus')}New work order</button></div>` : ''}
      <div class="panel"><h4>${icon('wrench')}Work orders · total ${gen().currency} ${U.money(U.sum(wos.filter(w => w.status !== 'cancelled'), w => +w.total))}</h4>${WO.mini(wos)}</div>`;
  },
  tab_details(v) {
    const dis = !canEdit();
    return `${GROUPS.map(g => `<div class="panel"><h4>${U.esc(g)}</h4><div class="form-grid vc-form" data-group="${U.esc(g)}">${FIELDS.filter(f => f.g === g && f.k !== 'status').map(f => R.input(f, v[f.k], { disabled: dis, prefix: 'fAll_' })).join('')}</div></div>`).join('')}
      ${dis ? '' : `<div class="vc-sticky-save"><button class="btn btn-primary" data-save="fAll">${icon('check')}Save all changes</button>${can('vc.fleet', 'delete') ? `<button class="btn btn-danger btn-sm" id="drDelete" style="margin-left:auto">${icon('trash')}Delete vehicle</button>` : ''}</div>`}`;
  },
  // v96: rentals, reservations, service & maintenance (work orders), traffic fines and Salik of the vehicle — loaded when
  // the History tab is opened (vc_vehicle_history), then the change log as before
  histHtml(h) {
    const m = n => U.money(Number(n || 0)), dt = x => x ? U.fmtDate(String(x).slice(0, 10)) : '—';
    const R = '../rentals/#/agreements/id/';
    const rent = h.rentals || [], wos = h.work_orders || [], res = (h.reservations || []).filter(r => ['pending', 'confirmed'].includes(r.status));
    const days = rent.reduce((t, r) => t + Number(r.days || 0), 0), rev = rent.reduce((t, r) => t + Number(r.invoiced || 0), 0);
    const woCost = wos.filter(w => w.status !== 'cancelled').reduce((t, w) => t + Number(w.total || 0), 0);
    const WT = { service: 'Service', maintenance: 'Maintenance', repair: 'Repair', accident: 'Accident', tyres: 'Tyres', inspection: 'Inspection', cleaning: 'Cleaning', other: 'Other' };
    const k = (tone, ic, label, val, sub) => `<div class="vh-k t-${tone}"><span>${icon(ic)}</span><div><small>${label}</small><b>${val}</b><em>${sub}</em></div></div>`;
    return `<div class="vh-ks">
        ${k('sky', 'key', 'Rentals', U.int(rent.length), `${U.int(days)} rental days`)}
        ${k('green', 'receipt', 'Invoiced', PCRAed.amt(m(rev)), 'rent & charges')}
        ${k('violet', 'wrench', 'Service & repairs', U.int(wos.length), PCRAed.amt(m(woCost)))}
        ${k('orange', 'alert', 'Traffic fines', U.int(h.fines.count), PCRAed.amt(m(h.fines.total)))}
        ${k('indigo', 'tag', 'Salik trips', U.int(h.salik.count), PCRAed.amt(m(h.salik.total)))}
      </div>
      ${h.rentals_visible === false ? '' : `<div class="panel"><h4>${icon('key')}Rentals <span class="muted">(${rent.length})</span>${res.length ? `<span class="spacer"></span><span class="chip sm t-amber">${res.length} reservation${res.length === 1 ? '' : 's'} coming</span>` : ''}</h4>
        ${rent.length || res.length ? `<div class="vh-tw"><table class="tbl vh-t"><thead><tr><th>Contract</th><th>Customer</th><th>From</th><th>To</th><th class="r">Days</th><th class="r">Km</th><th class="r">Invoiced</th></tr></thead><tbody>
          ${res.map(r => `<tr class="vh-res"><td><a class="mono" href="../rentals/#/reservations/open/${r.id}" target="_blank" rel="noopener">${U.esc(r.no)}</a><span class="cell-sub">reservation · ${U.esc(r.status)}</span></td><td>${U.esc(r.customer || '')}</td><td class="nowrap">${dt(r.from)}</td><td class="nowrap">${dt(r.to)}</td><td></td><td></td><td></td></tr>`).join('')}
          ${rent.map(r => `<tr><td><a class="mono" href="${R}${r.id}" target="_blank" rel="noopener" title="Open in Rentals">${U.esc(r.no)}</a><span class="cell-sub">${r.status === 'open' ? '<b class="vh-open">on rent now</b>' : U.esc(r.status)}${r.part ? ` · ${r.part === 'replacement' ? 'given as replacement' : 'replaced'}` : ''}${r.monthly ? ' · monthly' : ''}</span></td>
            <td>${U.esc(r.customer || '')}${r.company ? `<span class="cell-sub">${U.esc(r.company)}</span>` : ''}</td><td class="nowrap">${dt(r.from)}</td><td class="nowrap">${dt(r.to)}${r.returned_at || r.part === 'replaced' ? '' : '<span class="cell-sub">due</span>'}</td>
            <td class="r mono">${U.int(r.days)}</td><td class="r mono">${r.km_out != null && r.km_in != null ? U.int(r.km_in - r.km_out) : r.km_out != null ? `out ${U.int(r.km_out)}` : '—'}</td><td class="r mono">${m(r.invoiced)}</td></tr>`).join('')}
          </tbody></table></div>` : '<p class="muted small">Not rented in PRS yet.</p>'}</div>`}
      <div class="panel"><h4>${icon('wrench')}Service & maintenance <span class="muted">(${wos.length})</span><span class="spacer"></span>${can('vc.workorders', 'add') ? `<button class="btn btn-xs" id="vhWo">${icon('plus')}Work order</button>` : ''}</h4>
        ${wos.length ? `<div class="vh-tw"><table class="tbl vh-t"><thead><tr><th>Work order</th><th>Type</th><th>Status</th><th>Opened</th><th>Done</th><th class="r">Odometer</th><th class="r">Cost</th></tr></thead><tbody>
          ${wos.map(w => `<tr class="click" data-wo="${w.id}"><td><b class="mono">${U.esc(w.no || '')}</b><span class="cell-sub">${U.esc(w.title || '')}${w.vendor ? ' · ' + U.esc(w.vendor) : ''}</span></td><td>${U.esc(WT[w.type] || w.type || '')}</td>
            <td><span class="chip sm t-${w.status === 'completed' ? 'green' : w.status === 'cancelled' ? 'slate' : 'amber'}">${U.esc(w.status || '')}</span></td><td class="nowrap">${dt(w.opened_on)}</td><td class="nowrap">${dt(w.completed_on)}</td>
            <td class="r mono">${w.odometer ? U.int(w.odometer) : '—'}</td><td class="r mono">${m(w.total)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">No service or maintenance recorded yet.</p>'}</div>
      ${h.fines.count ? `<div class="panel"><h4>${icon('alert')}Traffic fines <span class="muted">(${U.int(h.fines.count)} · ${PCRAed.amt(m(h.fines.total))})</span></h4><div class="vh-tw"><table class="tbl vh-t"><thead><tr><th>When</th><th>Offence</th><th>Rental / customer</th><th>Status</th><th class="r">${PCRAed.SYM}</th></tr></thead><tbody>
          ${h.fines.latest.map(f => `<tr><td class="nowrap">${dt(f.at)}</td><td class="small">${U.esc(f.offense || '')}</td><td>${U.esc(f.agreement_no || '—')}<span class="cell-sub">${U.esc(f.customer || '')}</span></td><td>${U.esc(f.status || '')}</td><td class="r mono">${m(f.total)}</td></tr>`).join('')}</tbody></table></div>
          ${h.fines.count > h.fines.latest.length ? `<p class="muted small">Latest ${h.fines.latest.length} shown — all in Traffic Fines.</p>` : ''}</div>` : ''}
      ${h.salik.count ? `<p class="muted small vh-salik">${icon('tag')}<span>Salik: ${U.int(h.salik.count)} trips · ${PCRAed.amt(m(h.salik.total))} · last ${U.fmtTS(h.salik.last_at)} — details in <a href="../traffic/#/salik" target="_blank" rel="noopener">Salik Trips</a>.</span></p>` : ''}`;
  },
  async loadHist(id, fresh) {
    this.hist = this.hist || new Map();
    const box = () => $('#vhBox');
    const hit = this.hist.get(id);
    if (hit && !fresh && Date.now() - hit.at < 60000) { const b = box(); if (b) b.innerHTML = PCRAed.mark(this.histHtml(hit.h)); this.bindHist(); return; }
    try {
      const h = await API.call('vc_vehicle_history', { p_id: id });
      this.hist.set(id, { at: Date.now(), h });
      if (this.id === id && box()) { box().innerHTML = PCRAed.mark(this.histHtml(h)); this.bindHist(); }
    } catch (e) { const b = box(); if (b) b.innerHTML = PCRAed.mark(`<div class="notice amber">${icon('alert')}<span>Rentals / service history not available: ${U.esc(e.message)}${/vc_vehicle_history|function/i.test(e.message) ? ' — run migrations/SQL_067.sql' : ''}</span></div>`); }
  },
  bindHist() {
    const b = $('#vhBox'); if (!b) return;
    const wo = $('#vhWo', b); if (wo) wo.addEventListener('click', () => WO.edit(null, this.id));
    $$('[data-wo]', b).forEach(r => r.addEventListener('click', () => WO.edit(+r.dataset.wo)));
  },
  tab_history() {
    setTimeout(() => this.loadHist(this.id), 0);
    return `<div id="vhBox"><div class="vh-ks">${'<div class="skeleton" style="height:64px"></div>'.repeat(5)}</div><div class="panel">${Skel ? Skel.table(4) : '<div class="skeleton" style="height:120px"></div>'}</div></div>
      ${canEdit() ? `<div class="panel"><h4>${icon('note')}Add a note</h4><div class="grid" style="gap:8px"><textarea class="input" id="hnText" placeholder="E.g. scratch on rear bumper, customer complaint, police case number…" style="min-height:70px"></textarea><div><button class="btn btn-primary btn-sm" id="hnSave">${icon('check')}Save note</button></div></div></div>` : ''}
      <div class="panel"><h4>${icon('history')}Vehicle history</h4>${this.events === null ? '<div class="skeleton" style="height:80px"></div>' : this.timeline(this.events)}</div>`;
  },
  timeline(ev) {
    if (!ev.length) return '<p class="muted small">No history yet.</p>';
    return `<div class="timeline">${ev.map(e => `<div class="tl t-${Hist.tone(e.kind)}" style="--t:var(--${Hist.tone(e.kind)})"><b>${U.esc(e.summary || Hist.label(e.kind))}</b><small>${Hist.label(e.kind)} · ${U.esc(e.username || '')} · ${U.fmtTS(e.at)}</small>${e.kind === 'note' ? '' : Hist.changes(e.changes)}</div>`).join('')}</div>`;
  },
  bind(v, d) {
    $$('[data-carddl]', d).forEach(b => b.addEventListener('click', () => Cards.download(+b.dataset.carddl)));
    $$('[data-cardopen]', d).forEach(b => b.addEventListener('click', () => Cards.download(+b.dataset.cardopen, true)));
    $$('[data-carddel]', d).forEach(b => b.addEventListener('click', async () => {
      if (!(await Modal.confirm('Delete this registration card?', 'Only the stored card file is removed. The vehicle and its dates do not change.', 'Delete card', true))) return;
      try { await API.call('vc_delete_reg_card', { p_id: +b.dataset.carddel }); await Cards.load(); V.upsert(v); App.refreshView(); this.render(); this.loadEvents(); Toast.ok('Card deleted'); }
      catch (e) { Toast.err('Could not delete', e.message); }
    }));
    const dcf = $('#drCardFile', d);
    if (dcf) dcf.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; this.close(); location.hash = '#/import'; setTimeout(() => Views.import.read(f), 60); });
    $$('[data-fpass]', d).forEach(b => b.addEventListener('click', () => { if ((v.reg_passing || 'auto') !== b.dataset.fpass) Reg.save(v, { passing: b.dataset.fpass }); }));
    let ftag = v.reg_remark_tag || '';
    $$('[data-ftag]', d).forEach(b => b.addEventListener('click', () => {
      ftag = ftag === b.dataset.ftag ? '' : b.dataset.ftag;
      $$('[data-ftag]', d).forEach(x => { const on = x.dataset.ftag === ftag; x.classList.toggle('on', on); x.innerHTML = PCRAed.mark((on ? icon('check') : '') + REMARKS[x.dataset.ftag].label); });
    }));
    const frs = $('#frSave', d);
    if (frs) frs.addEventListener('click', () => {
      const data = { tag: ftag, remark: $('#frRemark', d).value.trim() };
      const p = REMARK_PASSING[ftag]; if (p && ftag !== v.reg_remark_tag && p !== v.passing) data.passing = p;
      Reg.save(v, data);
    });
    const frc = $('#frClear', d); if (frc) frc.addEventListener('click', () => Reg.save(v, { tag: '', remark: '' }));
    $$('[data-tab-go]', d).forEach(b => b.addEventListener('click', () => { this.tab = b.dataset.tabGo; this.render(); }));
    $$('[data-newwo]', d).forEach(b => b.addEventListener('click', () => WO.edit(null, v.id)));
    $$('[data-wo]', d).forEach(b => b.addEventListener('click', () => WO.edit(+b.dataset.wo)));
    $$('.copy-btn', d).forEach(b => b.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(b.dataset.copy).then(() => Toast.ok('Copied', b.dataset.copy)); }));
    $$('[data-save]', d).forEach(b => b.addEventListener('click', async () => {
      const box = b.dataset.save === 'fAll' ? d : $('#' + b.dataset.save, d);
      const patch = readForm(box, v);
      if (!Object.keys(patch).length) return Toast.show('Nothing changed');
      if ('chassis_no' in patch && !patch.chassis_no) return Toast.warn('Chassis number is required');
      b.disabled = true;
      try { await saveVehicle(v.id, patch); this.loadEvents(); }
      catch (e) { Toast.err('Could not save', e.message); }
      finally { b.disabled = false; }
    }));
    const del = $('#drDelete', d);
    if (del) del.addEventListener('click', async () => {
      if (!(await Modal.confirm('Delete this vehicle?', `${U.esc(v.plate)} · ${U.esc(V.title(v))} (${U.esc(v.chassis_no)}) will be removed with its work orders and history. Imports never delete vehicles — use “Sold” or “Inactive” status to keep the record instead.`, 'Delete vehicle', true))) return;
      try { await API.call('vc_delete_vehicle', { p_id: v.id }); State.vehicles = State.vehicles.filter(x => x.id !== v.id); State.byId.delete(v.id); State.wos = State.wos.filter(w => w.vehicle_id !== v.id); this.close(); App.badges(); App.refreshView(); Toast.ok('Vehicle deleted'); }
      catch (e) { Toast.err('Could not delete', e.message); }
    });
    const hs = $('#hnSave', d);
    if (hs) hs.addEventListener('click', async () => {
      const t = $('#hnText', d).value.trim(); if (!t) return Toast.warn('Write a note first');
      hs.disabled = true;
      try { await API.call('vc_add_note', { p_id: v.id, p_text: t }); Toast.ok('Note saved'); await this.loadEvents(); }
      catch (e) { Toast.err('Could not save note', e.message); hs.disabled = false; }
    });
  }
};

/* =====================================================================
   Forms — add / edit vehicle, change status
   ===================================================================== */
const Forms = {
  vehicle(v) {
    const isNew = !v;
    const src = v || { status: 'available', emirate: 'Dubai', plate_category: 'Private', service_interval_km: 10000 };
    const groups = GROUPS.map(g => `<div class="vc-fgroup"><h5>${U.esc(g)}</h5><div class="form-grid vc-form">${FIELDS.filter(f => f.g === g && (isNew || f.k !== 'status')).map(f => R.input(f, src[f.k], { prefix: 'fv_' })).join('')}</div></div>`).join('');
    Modal.open({
      title: isNew ? 'Add a vehicle' : `Edit ${U.esc(v.plate)} · ${U.esc(V.title(v))}`,
      sub: isNew ? 'Only the chassis number is required — everything else can be filled in later or by import.' : 'Change any field and save. Every change is kept in the vehicle history.',
      size: 'wide', body: `<div class="vc-fgroups" id="fvBox">${groups}</div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="fvSave">${icon('check')}${isNew ? 'Add vehicle' : 'Save changes'}</button>`,
      onOpen: m => {
        const ch = $('#fv_chassis_no', m); ch.addEventListener('input', () => { ch.value = ch.value.toUpperCase(); });
        $('#fvSave', m).addEventListener('click', async () => {
          const patch = readForm($('#fvBox', m), isNew ? null : v);
          if (isNew) Object.keys(patch).forEach(k => { if (patch[k] == null) delete patch[k]; });
          if (isNew && !patch.chassis_no) return Toast.warn('Enter the chassis number');
          if (!isNew && 'chassis_no' in patch && !patch.chassis_no) return Toast.warn('Chassis number is required');
          if (isNew) { const dup = State.vehicles.find(x => x.chassis_no === patch.chassis_no); if (dup) return Toast.warn('This chassis is already in the fleet', `${dup.plate} · ${V.title(dup)}`); }
          if (!isNew && !Object.keys(patch).length) return Modal.close();
          const b = $('#fvSave', m); b.disabled = true;
          try { const saved = await saveVehicle(isNew ? null : v.id, patch); Modal.close(); if (isNew) Drawer.open(saved.id); else if (Drawer.id === v.id) Drawer.loadEvents(); }
          catch (e) { Toast.err('Could not save', e.message); b.disabled = false; }
        });
      }
    });
  },
  /** Change status for one or many vehicles. v134: a side panel; money received (sold, total loss …) only when its switch is on */
  status(rows) {
    const one = rows.length === 1 ? rows[0] : null, Dl = global.VCDeals, deals = !!Dl && Dl.may('add'), OFF = ['sold', 'total_loss', 'stolen', 'inactive'];
    const cur = one ? one.status : '';
    Side.open({
      ico: 'flag', tone: one && STATUS[cur] ? STATUS[cur].tone : '', title: one ? 'Change status' : `Change status of ${U.plural(rows.length, 'vehicle')}`,
      sub: one ? `${R.plate(one)}<span>${U.esc(V.title(one))}, now ${STATUS[cur] ? STATUS[cur].label : cur}</span>` : 'The same status, note and date for every selected vehicle.', wide: rows.length > 1,
      tabs: deals ? [['main', 'Status'], ['deal', 'Money received']] : null,
      body: `<div class="dl-pane" data-pane="main"><div class="panel"><h4>${icon('flag')}New status</h4><div class="vc-status-grid" id="stGrid">${Object.entries(STATUS).map(([k, s]) => `<button type="button" class="vc-st t-${s.tone} ${k === cur ? 'cur' : ''}" data-st="${k}">${icon(s.icon)}<b>${s.label}</b>${k === cur ? '<small>current</small>' : ''}</button>`).join('')}</div></div>
        <div class="panel"><h4>${icon('calendar')}Details</h4><div class="wo-g2">
          <label class="field"><span>Effective from</span><input class="input" type="datetime-local" id="stSince" value="${this.nowLocal()}"></label>
          <label class="field"><span>Location / branch</span><input class="input" id="stLoc" value="${U.esc(one && one.location || '')}" placeholder="optional"></label>
        </div>
        <label class="field mt-sm"><span>Note</span><input class="input" id="stNote" placeholder="E.g. contract #12345, police report number, garage name…"></label>
        <div class="wo-g3 mt-sm" id="stSold" hidden>
          <label class="field"><span>Sale date</span><input class="input" type="date" id="stSaleDate" value="${U.todayISO()}"></label>
          <label class="field" data-plain><span>Sale price</span><input class="input" type="number" step="0.01" id="stSalePrice"></label>
          <label class="field" data-plain><span>Buyer</span><input class="input" id="stBuyer"></label>
        </div></div>${deals ? `<div class="panel" id="stMoney" hidden>${Dl.toggle('sale', 'dlOn')}</div>` : ''}</div>${deals ? '<div class="dl-pane dl-form" data-pane="deal" hidden></div>' : ''}`,
      foot: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="stGo" disabled>${icon('check')}Apply</button>`,
      onOpen: m => {
        let pick = null;
        const dl = deals ? Dl.attach(m, { kind: 'sale', at: '#dlOn', cars: () => rows.map(v => ({ key: String(v.id), plate: R.plate(v), name: U.esc(V.title(v)) })) }) : null;
        const plain = () => $$('[data-plain]', m).forEach(x => { x.hidden = !!dl && dl.on(); });      // price and buyer come from the money received
        if (dl) $('#dlOn input', m).addEventListener('change', () => setTimeout(plain, 0));
        $('#stGrid', m).addEventListener('click', e => {
          const b = e.target.closest('[data-st]'); if (!b) return;
          pick = b.dataset.st; Side.dirty = true; $$('.vc-st', m).forEach(x => x.classList.toggle('on', x === b));
          $('#stSold', m).hidden = pick !== 'sold'; $('#stGo', m).disabled = false;
          if (dl) { const off = OFF.includes(pick); $('#stMoney', m).hidden = !off; dl.show(off); dl.reason(pick); plain(); }
        });
        $('#stGo', m).addEventListener('click', async () => {
          if (!pick) return;
          const since = $('#stSince', m).value, note = $('#stNote', m).value.trim(), loc = $('#stLoc', m).value.trim(), money = !!dl && dl.on();
          const patch = { status: pick, status_note: note || null };
          if (since) patch.status_since = new Date(since).toISOString();
          if (loc || (one && one.location)) patch.location = loc || null;
          if (pick === 'sold') { patch.sale_date = $('#stSaleDate', m).value || null; if (!money) { const sp = $('#stSalePrice', m).value; if (sp) patch.sale_price = +sp; const by = $('#stBuyer', m).value.trim(); if (by) patch.buyer = by; } }
          const b = $('#stGo', m), patchOf = v => { const p = Object.assign({}, patch); if (v.status === pick) delete p.status_since; return p; };
          if (money) {   // the status, the money and the entry together, or nothing
            if (dl.check()) return; b.disabled = true; let ack = false; const nets = new Map(dl.form.nets().map(x => [x.key, x.net]));
            for (;;) {
              try { const r = await API.call('vc_status_deal', { p_vehicles: rows.map(v => ({ id: v.id, net: nets.get(String(v.id)), patch: v.status === pick && !note && !loc ? { status: pick } : patchOf(v) })), p_deal: Object.assign(dl.form.payload(), ack ? { ack } : {}) });
                Side.dirty = false; await Dl.done(r, dl.form); Side.close(); if (State.tables.fleet) State.tables.fleet.clearSel(); if (Drawer.id) Drawer.loadEvents(); Toast.ok(`Status set to ${STATUS[pick].label}`, Dl.text(r)); return; }
              catch (e) { if (/CONFIRM:/.test(e.message)) { if (!ack && await Dl.confirm(m, e)) { ack = true; continue; } } else Toast.err('Nothing was saved', Dl.msg(e)); b.disabled = false; return; }
            }
          }
          b.disabled = true;
          let ok = 0; const fail = [];
          for (const v of rows) {
            if (v.status === pick && !note && !loc) { ok++; continue; }
            try { await saveVehicle(v.id, patchOf(v), true); ok++; b.innerHTML = PCRAed.mark(`${icon('refresh')}${ok} / ${rows.length}`); }
            catch (e) { fail.push(`${v.plate}: ${e.message}`); }
          }
          Side.close();
          if (State.tables.fleet) State.tables.fleet.clearSel();
          if (fail.length) Toast.err(`${fail.length} not changed`, fail.slice(0, 3).join(' · ')); else Toast.ok(`Status set to ${STATUS[pick].label}`, U.plural(ok, 'vehicle'));
          if (Drawer.id) Drawer.loadEvents();
        });
      }
    });
  },
  nowLocal() { const d = new Date(); return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}T${U.pad(d.getHours())}:${U.pad(d.getMinutes())}`; }
};

/* =====================================================================
   Work orders — list, editor, print
   ===================================================================== */
const WO = {
  enrich(w) {
    w.plate = [w.plate_code, w.plate_no].filter(Boolean).join(' ') || '—';
    w.vehicle = [w.make, w.model].filter(Boolean).join(' ');
    w.active = !!(WO_STATUS[w.status] && WO_STATUS[w.status].active);
    w.overdue = w.active && w.due_on && V.daysTo(w.due_on) < 0;
    w.search = [w.customer_name, w.contract_ref, w.wo_no, w.plate, w.plate_no, w.vehicle, w.chassis_no, w.title, w.vendor, w.assigned_to, w.invoice_ref, WO_TYPES[w.wo_type]].filter(Boolean).join(' ').toLowerCase();
    return w;
  },
  mini(list) {
    if (!list.length) return '<p class="muted small">No work orders yet.</p>';
    return `<div class="mini-list">${list.map(w => `<div class="mini-item click" data-wo="${w.id}"><span class="mono small">${U.esc(w.wo_no)}</span><div class="grow"><b>${U.esc(w.title)}</b><small class="muted"> · ${WO_TYPES[w.wo_type] || w.wo_type} · ${U.fmtDate(w.opened_on)}${w.vendor ? ' · ' + U.esc(w.vendor) : ''}</small></div>${R.wo(w.status)}<span class="amt small">AED ${U.money(w.total)}</span></div>`).join('')}</div>`;
  },
  replace(w) {
    WO.enrich(w);
    const i = State.wos.findIndex(x => x.id === w.id);
    if (i >= 0) State.wos[i] = w; else State.wos.unshift(w);
  },

  /* --------------------------- editor (v116: customer, handling, reason; Complete / Cancel / Open again are their own steps) --------------------------- */
  edit(id, vehicleId, preset) {
    const w = id ? State.wos.find(x => x.id === id) : null;
    if (id && !w) return Toast.warn('Work order not found');
    const ro = !canEdit() || !can('vc.workorders', w ? 'edit' : 'add'), S = PCR.Service, M = global.VCMaint;
    let v = w ? State.byId.get(w.vehicle_id) : vehicleId ? State.byId.get(vehicleId) : null;
    const g = gen(), act = !w || w.active;
    const d = w || Object.assign({ wo_type: 'service', priority: 'normal', status: 'open', opened_on: U.todayISO(), vat_rate: g.vat_rate, discount: 0, items: [], set_maintenance: true, handling: 'company', odometer: v && v.odometer || '' }, Object.fromEntries(Object.entries(preset || {}).filter(([, x]) => x !== undefined)));
    const items = (d.items && d.items.length ? d.items : [{ kind: 'part', desc: '', qty: 1, price: '' }]);
    const dis = ro ? 'disabled' : '';
    const sel = (id2, obj, val) => `<select class="select" id="${id2}" ${dis}>${Object.entries(obj).map(([k, x]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${typeof x === 'string' ? x : x.label}</option>`).join('')}</select>`;
    const vOpt = x => `${x.plate} · ${V.title(x)} · ${x.chassis_no}`;
    const stOpts = act ? Object.fromEntries(Object.entries(WO_STATUS).filter(([, x]) => x.active)) : { [w.status]: WO_STATUS[w.status] };
    const seg = (a, b) => `<button type="button" data-h="${a}" class="${(d.handling || 'company') === a ? 'on' : ''}" ${dis}>${b}</button>`;
    let ackSecond = '', other = null;
    const hd = act ? '' : w.status === 'completed'
      ? `<div class="notice green mt-0">${icon('check')}<span><b>Completed</b> ${U.fmtDT(w.completed_at) || U.fmtDate(w.completed_on)}${w.completed_km ? ` at <b>${U.int(w.completed_km)} km</b>` : ''}${w.completed_by ? ' · by ' + U.esc(w.completed_by) : ''} · cost ${g.currency} <b>AED ${U.money(w.total)}</b>${w.advanced ? ` · next service at <b>${U.int(w.next_due_km)} km</b>` : ''}${w.completion_notes ? `<br>${U.esc(w.completion_notes)}` : ''}</span></div>`
      : `<div class="notice mt-0">${icon('x')}<span><b>Cancelled</b> ${w.cancelled_at ? U.fmtTS(w.cancelled_at) : ''}${w.cancelled_by ? ' · by ' + U.esc(w.cancelled_by) : ''}${w.cancel_reason ? ' — ' + U.esc(w.cancel_reason) : ''}</span></div>`;
    const n = (w && w.items || []).length, plate = v ? `<span class="plate"><i>${U.esc(v.plate_code || '')}</i>${U.esc(v.plate_no || '')}</span>${U.esc(V.title(v))}` : 'Choose the vehicle';
    const inp = (id2, l, val, x = '') => `<label class="field"><span>${l}</span><input class="input" id="${id2}" value="${U.esc(val == null ? '' : val)}" ${x} ${dis}></label>`;
    Side.open({
      title: w ? `Work order ${U.esc(w.wo_no)}` : 'New work order', sub: w ? plate : `<span id="woSub">${plate}</span>`, ico: 'wrench', tone: w ? WO_STATUS[w.status].tone : 'indigo', wide: true, tab: preset && preset.tab,
      chips: w ? `${R.wo(w.status).replace('chip sm', 'chip')}<span class="chip t-violet">${U.esc(WO_TYPES[w.wo_type] || w.wo_type)}</span>${w.handling === 'customer' ? '<span class="chip t-sky">Customer self-service</span>' : ''}${w.need_replacement ? '<span class="chip t-amber">Replacement car needed</span>' : ''}${w.overdue ? '<span class="chip t-rose">Past due</span>' : ''}` : '',
      tabs: [['details', 'Details'], ['cost', 'Parts &amp; cost', n || '']].concat(w ? [['customer', 'Customer &amp; messages'], ['history', 'History']] : []),
      body: `<div data-pane="details" class="wo-pane">${hd}
        <div class="panel"><h4>${icon('car')}Vehicle &amp; service</h4>
          <div class="wo-g3"><label class="field wo-2"><span>Vehicle *</span>${w ? `<input class="input" value="${U.esc(v ? vOpt(v) : w.plate)}" disabled>` : `<input class="input" id="woVehicle" list="woVehList" placeholder="Type plate, model or chassis…" value="${v ? U.esc(vOpt(v)) : ''}" ${dis}><datalist id="woVehList">${State.vehicles.filter(x => x.active).map(x => `<option value="${U.esc(vOpt(x))}">`).join('')}</datalist>`}</label>
            ${inp('woOdo', 'Odometer (km)', d.odometer || '', `type="number" ${act ? '' : 'disabled'}`)}</div>
          <div id="woInfo"></div></div>
        <div class="panel"><h4>${icon('wrench')}Job</h4>
          <div class="wo-g3"><label class="field"><span>Service type</span>${sel('woType', WO_TYPES, d.wo_type)}</label><label class="field"><span>Priority</span>${sel('woPrio', PRIORITY, d.priority)}</label><label class="field"><span>Status</span>${sel('woStatus', stOpts, d.status)}</label></div>
          <div class="wo-g3 mt-sm"><label class="field"><span>Title / job *</span><input class="input" id="woTitle" value="${U.esc(d.title || '')}" placeholder="E.g. 20,000 km service" ${dis}></label>${inp('woOpened', 'Opened on', d.opened_on, 'type="date"')}${inp('woDue', 'Planned / due on', d.due_on, 'type="date"')}</div>
          <div class="wo-g2 mt-sm"><label class="field"><span>Reason</span><textarea class="input" id="woReason" rows="3" placeholder="Why: service due, noise from the brakes, warning light…" ${dis}>${U.esc(d.reason || '')}</textarea></label>
            <label class="field"><span>Description of work</span><textarea class="input" id="woDesc" rows="3" placeholder="What the workshop has to do…" ${dis}>${U.esc(d.description || '')}</textarea></label></div></div>
        <div class="panel"><h4>${icon('key')}Who takes the car to the workshop</h4>
          <div class="wo-handle"><div class="rr-seg wo-seg" id="woHandle">${seg('company', 'We arrange it')}${seg('customer', 'Customer goes himself')}</div>
            <label class="switch" id="woReplBox"><input type="checkbox" id="woRepl" ${d.need_replacement ? 'checked' : ''} ${dis}><i></i><span>Customer needs a <b>replacement car</b></span></label></div>
          <label class="field mt-sm" id="woReplNote"><span>Replacement note</span><input class="input" id="woReplTxt" value="${U.esc(d.replacement_note || '')}" placeholder="Exchange it from the rental when the car is ready" ${dis}></label>
          ${act ? `<p class="small muted mt-sm">${icon('info')} While this order is open the car is <b>Under maintenance</b> by itself. A rented car stays <b>Rented</b> and shows Under maintenance as well.</p>` : ''}</div>
        <div class="panel"><h4>${icon('building')}Workshop &amp; staff</h4>
          <div class="wo-g2">${inp('woVendor', 'Workshop / vendor', d.vendor, 'list="woVendors"')}${inp('woVContact', 'Workshop contact', d.vendor_contact)}${inp('woReported', 'Reported by', d.reported_by || (w ? '' : (State.user.full_name || State.user.username)))}${inp('woAssigned', 'Assigned to', d.assigned_to)}</div>
          <datalist id="woVendors">${[...new Set(State.wos.map(x => x.vendor).filter(Boolean))].map(x => `<option value="${U.esc(x)}">`).join('')}</datalist>
          <label class="field mt-sm"><span>Internal notes</span><input class="input" id="woNotes" value="${U.esc(d.notes || '')}" placeholder="Not printed" ${dis}></label></div></div>
      <div data-pane="cost" class="wo-pane" hidden>
        <div class="panel"><h4>${icon('list')}Parts &amp; labour<span class="spacer"></span>${ro ? '' : `<button type="button" class="btn btn-xs" id="woAdd">${icon('plus')}Line</button>`}</h4>
          <div class="mt-tbl"><table class="tbl vc-items"><thead><tr><th style="width:100px">Kind</th><th>Description</th><th class="right" style="width:76px">Qty</th><th class="right" style="width:104px">Unit price</th><th class="right" style="width:96px">Amount</th><th style="width:34px"></th></tr></thead>
            <tbody id="woItems">${items.map(it => this.itemRow(it, ro)).join('')}</tbody></table></div>
          <div class="vc-totals" id="woTotals"></div><p class="small muted mt-sm">Optional. The total cost is entered when the order is completed.</p></div>
        <div class="panel"><h4>${icon('coins')}Cost &amp; invoice</h4><div class="wo-g3">${inp('woDisc', 'Discount', d.discount || 0, 'type="number" step="0.01"')}${inp('woVat', 'VAT %', d.vat_rate == null ? g.vat_rate : d.vat_rate, 'type="number" step="0.01"')}${inp('woInv', 'Invoice ref.', d.invoice_ref)}
          ${w && w.status === 'completed' ? inp('woFinal', `Total service cost (${g.currency})`, w.total, 'type="number" step="0.01" min="0"') : ''}</div></div></div>
      ${w ? `<div data-pane="customer" class="wo-pane" hidden><div class="panel"><h4>${icon('user')}Customer at the opening</h4>${w.customer_name ? `<dl class="kv"><dt>Name</dt><dd>${U.esc(w.customer_name)}</dd><dt>Contract</dt><dd>${w.contract_ref ? 'CNo ' + U.esc(String(w.contract_ref).replace(/^CNo-?/i, '')) : '—'}</dd><dt>Contact</dt><dd>${U.esc([w.customer_mobile ? '+' + w.customer_mobile : '', w.customer_email].filter(Boolean).join(' · ') || '—')}</dd></dl>` : '<p class="muted small">Nobody had the car when this order was opened.</p>'}</div><div id="woMsgs">${Skel ? Skel.table(2) : ''}</div></div>
      <div data-pane="history" class="wo-pane" hidden><div class="panel"><h4>${icon('gauge')}Service schedule</h4><dl class="kv"><dt>Before this order</dt><dd>${w.last_service_km ? `last service ${U.int(w.last_service_km)} km${w.last_service_date ? ' · ' + U.fmtDate(w.last_service_date) : ''}` : 'no service recorded'}${w.next_service_km ? ` · next at ${U.int(w.next_service_km)} km` : ''}</dd>
          ${w.completed_km ? `<dt>At completion</dt><dd>${U.int(w.completed_km)} km · ${w.advanced ? `next service moved to <b>${U.int(w.next_due_km)} km</b>` : 'the schedule did not change'}</dd>` : ''}${w.second_reason ? `<dt>Second order</dt><dd>${U.esc(w.second_reason)}</dd>` : ''}</dl></div>
        <div class="panel"><h4>${icon('history')}What happened</h4><div id="woHist">${Skel ? Skel.table(3) : ''}</div></div></div>` : ''}`,
      foot: `${w && can('vc.workorders', 'delete') ? `<button class="btn btn-sm btn-danger" id="woDel" title="Delete the order">${icon('trash')}</button>` : ''}
        ${w && act && !ro ? `<button class="btn" id="woCancel">Cancel order</button>` : ''}${w && !act && can('vc.maintenance', 'delete') ? `<button class="btn" id="woReopen">${icon('refresh')}Open again</button>` : ''}<span class="spacer"></span>
        <button class="btn" data-close>Close</button>${w ? `<button class="btn" id="woPrint">${icon('print')}Print</button>` : ''}
        ${ro ? '' : `<button class="btn ${w ? (act ? '' : 'btn-primary') : ''}" id="woSave">${icon('check')}${w ? 'Save' : 'Create'}</button>${w ? '' : `<button class="btn btn-primary" id="woSavePrint">${icon('print')}Create &amp; print</button>`}${w && act ? `<button class="btn btn-primary" id="woDoneBtn">${icon('check')}Complete…</button>` : ''}`}`,
      onOpen: m => {
        let handling = d.handling || 'company';
        const findV = () => { const txt = ($('#woVehicle', m) || {}).value; if (!txt) return null; const t = txt.trim();
          return State.vehicles.find(x => vOpt(x) === t) || State.vehicles.find(x => x.active && (x.chassis_no === t.toUpperCase() || x.plate.replace(/\s/g, '').toLowerCase() === t.replace(/\s/g, '').toLowerCase())); };
        // the car's service status and its customer, live with the odometer typed
        const info = () => {
          if (!w) { v = findV() || null; $('#woSub', m).innerHTML = PCRAed.mark(v ? `<span class="plate"><i>${U.esc(v.plate_code || '')}</i>${U.esc(v.plate_no || '')}</span>${U.esc(V.title(v))}` : 'Choose the vehicle'); }
          const box = $('#woInfo', m); if (!v) { box.innerHTML = ''; return; }
          const km = +$('#woOdo', m).value || v.odometer, s = act ? S.calc(km, v.next_service_km, g.service_alert_km) : null, h = w ? null : M && M.holder(v);
          other = w ? null : State.wos.find(x => x.vehicle_id === v.id && x.active);
          const who = w ? (w.customer_name ? { name: w.customer_name, ref: w.contract_ref, mobile: w.customer_mobile, email: w.customer_email, state: 'ok' } : null) : h && h.state !== 'none' ? h : null;
          box.innerHTML = PCRAed.mark(`<div class="wo-info"><div>${icon('gauge')}<span><b>${s ? S.text(s) : 'At opening'}</b><small>${v.last_service_km || (w && w.last_service_km) ? `Last service ${U.int((w || v).last_service_km || v.last_service_km)} km` : 'No service recorded'}${(w ? w.next_service_km : v.next_service_km) ? ` · next at ${U.int(w ? w.next_service_km : v.next_service_km)} km` : ''}</small></span>${s ? S.chip(s) : ''}</div>
            <div>${icon('user')}<span><b>${who ? U.esc(who.name) : 'No customer has the car'}</b><small>${who ? [who.ref ? 'CNo ' + U.esc(String(who.ref).replace(/^CNo-?/i, '')) : '', who.mobile ? '+' + U.esc(who.mobile) : '', U.esc(who.email || '')].filter(Boolean).join(' · ') : 'Nobody to inform'}</small></span>${who && who.state !== 'ok' && who.state !== 'old' ? '<span class="chip sm t-amber">To check</span>' : ''}</div></div>
            ${other ? `<div class="notice amber">${icon('alert')}<span><b>${U.esc(other.wo_no)}</b> (${U.esc(other.title)}) is already open for this car. Use it — or give the reason for a second order.<br><button type="button" class="btn btn-xs mt-sm" data-other="${other.id}">Open ${U.esc(other.wo_no)}</button></span><label class="field grow"><span>Reason for a second order</span><input class="input input-sm" id="woSecond" value="${U.esc(ackSecond)}"></label></div>` : ''}`);
        };
        const recalc = () => {
          let p = 0, l = 0, o = 0;
          $$('#woItems tr', m).forEach(tr => {
            const q = +$('.wi-qty', tr).value || 0, pr = +$('.wi-price', tr).value || 0, a = Math.round(q * pr * 100) / 100;
            PCRAed.put($('.wi-amt', tr), 'AED ' + U.money(a));
            const k = $('.wi-kind', tr).value; if (k === 'labour') l += a; else if (k === 'other') o += a; else p += a;
          });
          const disc = +$('#woDisc', m).value || 0, vat = +$('#woVat', m).value || 0, sub = Math.max(0, p + l + o - disc), va = Math.round(sub * vat) / 100;
          $('#woTotals', m).innerHTML = PCRAed.mark(`<span>Parts <b>AED ${U.money(p)}</b></span><span>Labour <b>AED ${U.money(l)}</b></span>${o ? `<span>Other <b>AED ${U.money(o)}</b></span>` : ''}${disc ? `<span>Discount <b>AED −${U.money(disc)}</b></span>` : ''}<span>VAT ${vat}% <b>AED ${U.money(va)}</b></span><span class="tot">Total ${g.currency} <b>AED ${U.money(sub + va)}</b></span>`);
        };
        const paintH = () => { $$('#woHandle [data-h]', m).forEach(b => b.classList.toggle('on', b.dataset.h === handling)); const own = handling === 'customer'; $('#woReplBox', m).hidden = own; $('#woReplNote', m).hidden = own || !$('#woRepl', m).checked; };
        const autoTitle = () => { const t = $('#woTitle', m); if (!w && (!t.value.trim() || t.dataset.auto === t.value)) { t.value = t.dataset.auto = $('#woType', m).value === 'other' ? '' : WO_TYPES[$('#woType', m).value]; } };
        m.addEventListener('input', e => { if (e.target.closest('#woItems') || e.target.id === 'woDisc' || e.target.id === 'woVat') recalc(); if (e.target.id === 'woSecond') ackSecond = e.target.value; if (e.target.id === 'woOdo') { clearTimeout(m._t); m._t = setTimeout(info, 250); } });
        m.addEventListener('change', e => { if (e.target.matches('.wi-kind')) recalc(); if (e.target.id === 'woRepl') paintH(); if (e.target.id === 'woType') autoTitle();
          if (e.target.id === 'woVehicle') { const x = findV(); if (x) $('#woOdo', m).value = x.odometer || ''; info(); } });
        m.addEventListener('click', e => { const x = e.target.closest('.wi-del'); if (x) { x.closest('tr').remove(); recalc(); } const h = e.target.closest('[data-h]'); if (h && !ro) { handling = h.dataset.h; paintH(); }
          const o = e.target.closest('[data-other]'); if (o) { Side.close(); WO.edit(+o.dataset.other); } });
        const add = $('#woAdd', m); if (add) add.addEventListener('click', () => { $('#woItems', m).insertAdjacentHTML('beforeend', PCRAed.mark(this.itemRow({ kind: 'part', qty: 1 }))); recalc(); const r = $$('#woItems tr', m).pop(); $('.wi-desc', r).focus(); });
        recalc(); info(); paintH(); autoTitle();
        if (w && M) M.woMessages(w, $('#woMsgs', m), $('#woHist', m));
        const on = (q, f) => { const b = $(q, m); if (b) b.addEventListener('click', f); };
        on('#woPrint', () => WO.print(w));
        on('#woDoneBtn', async () => { if (Side.dirty && !(await save(false, null, true))) return; M.complete(w.id); });
        on('#woCancel', () => M.cancel(w.id));
        on('#woReopen', () => M.reopen(w.id));
        on('#woDel', async () => {
          if (!(await Modal.confirm(`Delete work order ${U.esc(w.wo_no)}?`, 'It will be removed from the vehicle and from reports. Cancelling keeps the record instead.', 'Delete', true))) return;
          try { const r = await API.call('vc_delete_work_order', { p_id: w.id }); Side.close(); State.wos = State.wos.filter(x => x.id !== w.id); App.vehicleChanged(r.vehicle); Toast.ok('Work order deleted'); }
          catch (e) { Toast.err('Could not delete', e.message); }
        });
        const save = async (print, extra, stay) => {
          if (!w) { const hit = findV(); if (!hit) { Side.tab('details'); $('#woVehicle', m).focus(); return Toast.warn('Choose the vehicle from the list'); } v = hit; }
          const title = $('#woTitle', m).value.trim(); if (!title) { Side.tab('details'); $('#woTitle', m).focus(); return Toast.warn('Give the work order a title'); }
          if (other && !ackSecond.trim()) { Side.tab('details'); const f = $('#woSecond', m); if (f) f.focus(); return Toast.warn(`${other.wo_no} is already open for this car`, 'Open it, or enter the reason for a second order.'); }
          const data = Object.assign({
            vehicle_id: v ? v.id : w.vehicle_id, wo_type: $('#woType', m).value, priority: $('#woPrio', m).value, status: $('#woStatus', m).value, title,
            opened_on: $('#woOpened', m).value, due_on: $('#woDue', m).value, odometer: $('#woOdo', m).value, reason: $('#woReason', m).value, description: $('#woDesc', m).value,
            vendor: $('#woVendor', m).value, vendor_contact: $('#woVContact', m).value, reported_by: $('#woReported', m).value, assigned_to: $('#woAssigned', m).value,
            handling, need_replacement: handling === 'company' && $('#woRepl', m).checked, replacement_note: $('#woReplTxt', m).value, second_reason: ackSecond.trim(),
            discount: $('#woDisc', m).value, vat_rate: $('#woVat', m).value, invoice_ref: $('#woInv', m).value, notes: $('#woNotes', m).value,
            set_maintenance: true,   // v123: always
            items: $$('#woItems tr', m).map(tr => ({ kind: $('.wi-kind', tr).value, desc: $('.wi-desc', tr).value.trim(), qty: $('.wi-qty', tr).value, price: $('.wi-price', tr).value })).filter(x => x.desc)
          }, $('#woFinal', m) ? { final_cost: $('#woFinal', m).value } : {}, extra || {});
          const bs = $$('#woSave,#woSavePrint', m); bs.forEach(b => { b.disabled = true; });
          try {
            const r = await API.call('vc_save_work_order', { p_id: w ? w.id : null, p_data: data });
            WO.replace(r.work_order); App.vehicleChanged(r.vehicle);
            Side.dirty = false; if (!stay) { if (w) WO.edit(w.id, null, { tab: ($('[data-side].on', m) || {}).dataset.side }); else Side.close(); }
            Toast.ok(w ? `Work order ${r.work_order.wo_no} saved` : `Work order ${r.work_order.wo_no} created`, `${r.work_order.plate || ''} · ${title}`);
            if (Drawer.id === r.vehicle.id) Drawer.loadEvents();
            if (print) WO.print(State.wos.find(x => x.id === r.work_order.id));
            return true;
          } catch (e) {
            bs.forEach(b => { b.disabled = false; });
            if (/CHECK_KM/.test(e.message)) { if (await M.ask(m, e.message.replace(/^.*CHECK_KM: /, ''))) return save(print, { confirm: true }); return; }
            if (/OPEN_ORDER/.test(e.message)) { await App.load(false).catch(() => {}); info(); return Toast.warn('Another work order was opened for this car', e.message.replace(/^.*OPEN_ORDER: /, '')); }
            Toast.err('Could not save the work order', e.message);
          }
        };
        on('#woSave', () => save(false));
        on('#woSavePrint', () => save(true));
      }
    });
  },
  itemRow(it, ro) {
    const dis = ro ? 'disabled' : '';
    return `<tr><td><select class="select input-sm wi-kind" ${dis}>${[['part', 'Part'], ['labour', 'Labour'], ['other', 'Other']].map(([k, l]) => `<option value="${k}" ${it.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input class="input input-sm wi-desc" value="${U.esc(it.desc || '')}" placeholder="E.g. engine oil 5W-30" ${dis}></td>
      <td><input class="input input-sm wi-qty right" type="number" step="0.01" value="${U.esc(it.qty == null ? 1 : it.qty)}" ${dis}></td>
      <td><input class="input input-sm wi-price right" type="number" step="0.01" value="${U.esc(it.price == null ? '' : it.price)}" ${dis}></td>
      <td class="right amt wi-amt"></td><td>${ro ? '' : `<button class="icon-btn sm ghost wi-del" title="Remove line">${icon('x')}</button>`}</td></tr>`;
  },

  /* --------------------------- print (v116: the half-page of the invoices, shown first) --------------------------- */
  print(w) { return w && global.VCMaint ? global.VCMaint.woPdf(w) : null; }
};

Views.workorders = {
  build(el) {
    el.innerHTML = PCRAed.mark(`<div class="section-head"><div><h2>Work orders</h2><p>Service, repairs and maintenance · click a row to open, edit or print</p></div><span class="spacer"></span>
        ${can('vc.workorders', 'add') ? `<button class="btn btn-primary btn-sm" id="woNew">${icon('plus')}New work order</button>` : ''}</div>
      <div class="filter-chips" id="woChips"></div>
      <div class="filters"><label>${icon('filter')}Filter</label>
        <select class="select input-sm" id="woFType"><option value="">Any type</option>${Object.entries(WO_TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <label>${icon('calendar')}Opened</label><input class="input input-sm" type="date" id="woFrom"><span class="muted">→</span><input class="input input-sm" type="date" id="woTo">
        <select class="select input-sm" id="woFVendor"><option value="">Any vendor</option></select></div>
      <div id="woTable"></div>`);
    const n = $('#woNew', el); if (n) n.addEventListener('click', () => WO.edit(null));
    $('#woChips', el).addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { State.ui.wo.chip = c.dataset.chip; this.update(el); } });
    ['#woFType', '#woFrom', '#woTo', '#woFVendor'].forEach(s => $(s, el).addEventListener('change', () => this.update(el)));
    State.tables.wo = new DataTable($('#woTable', el), {
      title: 'Work orders', exportName: 'work_orders', rowKey: w => w.id, sort: { key: 'opened_on', dir: 'desc' },
      columns: [
        { key: 'wo_no', label: 'WO No', html: w => `<span class="mono small">${U.esc(w.wo_no)}</span>` },
        { key: 'plate', label: 'Vehicle', get: w => `${w.plate} ${w.vehicle}`, html: w => `<div class="cell-main"><span class="plate"><i>${U.esc(w.plate_code || '')}</i>${U.esc(w.plate_no || '')}</span></div><span class="cell-sub">${U.esc(w.vehicle)}</span>`, exp: w => w.plate, xlabel: 'Plate' },
        { key: 'vehicle', label: 'Model', hidden: true },
        { key: 'chassis_no', label: 'Chassis No', hidden: true },
        { key: 'wo_type', label: 'Type', get: w => WO_TYPES[w.wo_type] || w.wo_type },
        { key: 'customer_name', label: 'Customer', get: w => [w.customer_name, w.contract_ref].filter(Boolean).join(' '), html: w => w.customer_name ? `<div class="cell-main vc-ell">${U.esc(w.customer_name)}</div><span class="cell-sub">${w.contract_ref ? 'CNo ' + U.esc(String(w.contract_ref).replace(/^CNo-?/i, '')) : ''}${w.handling === 'customer' ? ' · self-service' : ''}</span>` : `<span class="muted">${w.handling === 'customer' ? 'Self-service' : '—'}</span>` },
        { key: 'handling', label: 'Handling', hidden: true, get: w => w.handling === 'customer' ? 'Customer self-service' : 'Company' },
        { key: 'completed_km', label: 'Service km', hidden: true },
        { key: 'title', label: 'Job', html: w => `<div class="cell-main">${U.esc(w.title)}</div>${w.vendor ? `<span class="cell-sub">${U.esc(w.vendor)}</span>` : ''}` },
        { key: 'vendor', label: 'Vendor', hidden: true },
        { key: 'priority', label: 'Priority', get: w => PRIORITY[w.priority] ? PRIORITY[w.priority].label : w.priority, html: w => R.prio(w.priority), sortGet: w => ['low', 'normal', 'high', 'urgent'].indexOf(w.priority) },
        { key: 'status', label: 'Status', get: w => WO_STATUS[w.status] ? WO_STATUS[w.status].label : w.status, html: w => R.wo(w.status) + (w.overdue ? '<span class="cell-sub" style="color:var(--rose)">past due</span>' : '') },
        { key: 'opened_on', label: 'Opened', type: 'date', html: w => U.fmtDate(w.opened_on) },
        { key: 'due_on', label: 'Due', type: 'date', html: w => w.due_on ? U.fmtDate(w.due_on) : '—' },
        { key: 'completed_on', label: 'Completed', type: 'date', html: w => w.completed_on ? U.fmtDate(w.completed_on) : '—', hidden: true },
        { key: 'parts_total', label: 'Parts', type: 'num', align: 'right', numeric: true, sum: true, hidden: true },
        { key: 'labour_total', label: 'Labour', type: 'num', align: 'right', numeric: true, sum: true, hidden: true },
        { key: 'vat_amount', label: 'VAT', type: 'num', align: 'right', numeric: true, sum: true, hidden: true },
        { key: 'total', label: 'Total', type: 'num', align: 'right', numeric: true, sum: true, html: w => `<span class="amt">AED ${U.money(w.total)}</span>` },
        { key: 'invoice_ref', label: 'Invoice', hidden: true },
        { key: 'act', label: '', sortable: false, export: false, html: w => `<button class="icon-btn sm ghost" data-print="${w.id}" title="Print / PDF">${icon('print')}</button>${w.active && can('vc.workorders', 'edit') ? `<button class="btn btn-xs" data-done="${w.id}" title="Mileage, date and cost — closes the order">${icon('check')}Complete</button>` : ''}` }
      ],
      onRowClick: w => WO.edit(w.id)
    });
    el.addEventListener('click', e => { const p = e.target.closest('[data-print]'); if (p) { e.stopPropagation(); WO.print(State.wos.find(x => x.id === +p.dataset.print)); } const q = e.target.closest('[data-done]'); if (q) { e.stopPropagation(); global.VCMaint.complete(+q.dataset.done); } }, true);
  },
  update(el) {
    const ws = State.wos || [], c = State.ui.wo.chip || 'active';
    const chips = [['active', 'Open (all)', ws.filter(w => w.active).length, 'indigo']].concat(Object.entries(WO_STATUS).map(([k, s]) => [k, s.label, ws.filter(w => w.status === k).length, s.tone]), [['overdue', 'Past due', ws.filter(w => w.overdue).length, 'rose'], ['all', 'All', ws.length, 'slate']]);
    $('#woChips', el).innerHTML = PCRAed.mark(chips.map(([k, l, n, t]) => `<button class="fchip ${c === k ? 'active' : ''}" data-chip="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(n)}</i></button>`).join(''));
    const vs = $('#woFVendor', el), cur = vs.value;
    vs.innerHTML = PCRAed.mark('<option value="">Any vendor</option>' + [...new Set(ws.map(w => w.vendor).filter(Boolean))].sort().map(x => `<option ${x === cur ? 'selected' : ''}>${U.esc(x)}</option>`).join(''));
    const ty = $('#woFType', el).value, from = $('#woFrom', el).value, to = $('#woTo', el).value, ven = vs.value;
    let rows = ws;
    if (c === 'active') rows = rows.filter(w => w.active); else if (c === 'overdue') rows = rows.filter(w => w.overdue); else if (c !== 'all') rows = rows.filter(w => w.status === c);
    if (ty) rows = rows.filter(w => w.wo_type === ty);
    if (from) rows = rows.filter(w => w.opened_on >= from);
    if (to) rows = rows.filter(w => w.opened_on <= to);
    if (ven) rows = rows.filter(w => w.vendor === ven);
    State.tables.wo.o.pdfSub = [from || to ? `Opened ${from ? U.fmtDate(from) : '…'} – ${to ? U.fmtDate(to) : '…'}` : '', `${U.int(rows.length)} work orders · total ${gen().currency} ${U.money(U.sum(rows.filter(w => w.status !== 'cancelled'), w => +w.total))}`].filter(Boolean).join(' · ');
    State.tables.wo.setRows(rows);
  }
};

/* =====================================================================
   Registrations · Salik tags · Rental rates
   ===================================================================== */
/** Bulk update through the import function (one call, history kept per vehicle) */
async function bulkUpdate(rows, label) {
  let done = { added: 0, updated: 0, unchanged: 0, skipped: 0, errors: [] };
  for (let i = 0; i < rows.length; i += 200) {
    const r = await API.call('vc_import', { p_rows: rows.slice(i, i + 200), p_mode: 'csv', p_file: null, p_opts: { label } });
    ['added', 'updated', 'unchanged', 'skipped'].forEach(k => { done[k] += r[k]; }); done.errors = done.errors.concat(r.errors || []);
  }
  await App.load(false);
  return done;
}
/** inline input inside a table cell; saves on change */
function inlineInput(v, k, type, w) {
  if (!canField(k)) return v[k] == null || v[k] === '' ? '<span class="muted">—</span>' : (type === 'number' ? `<span class="amt">AED ${U.money(v[k])}</span>` : `<span class="mono small">${U.esc(v[k])}</span>`);
  return `<input class="input input-sm vc-inline${type === 'number' ? ' right' : ' mono'}" type="${type}" ${type === 'number' ? 'step="0.01" min="0"' : ''} data-inline="${k}" data-id="${v.id}" value="${U.esc(v[k] == null ? '' : v[k])}" style="width:${w || 110}px">`;
}
function bindInline(el) {
  el.addEventListener('change', async e => {
    const inp = e.target.closest('[data-inline]'); if (!inp) return;
    const v = State.byId.get(+inp.dataset.id), k = inp.dataset.inline;
    let val = inp.value.trim(); if (val === '') val = null; else if (inp.type === 'number') val = U.r2(+val);
    inp.classList.remove('saved', 'bad'); inp.disabled = true;
    try { await saveCall(v.id, { [k]: val }).then(x => { V.upsert(x); }); inp.classList.add('saved'); App.badges(); if (Drawer.id === v.id) Drawer.render(); }
    catch (err) { inp.classList.add('bad'); inp.value = v[k] == null ? '' : v[k]; Toast.err('Not saved', err.message); }
    finally { inp.disabled = false; }
  });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-inline]')) e.target.blur(); });
}
const chipsHtml = (chips, cur) => chips.map(([k, l, n, t]) => `<button class="fchip ${cur === k ? 'active' : ''}" data-chip="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(n)}</i></button>`).join('');

/* ------------------------------ Registrations ------------------------------ */
/** small popover next to a button (passing / remarks editors) */
const Pop = {
  el: null,
  open(anchor, html, bind) {
    this.close();
    const el = document.createElement('div');
    el.className = 'vc-pop';
    el.innerHTML = PCRAed.mark(html);
    document.body.appendChild(el);
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    let left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    let top = r.bottom + 6; if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    el.style.left = left + 'px'; el.style.top = top + 'px';
    this.el = el; this.anchor = anchor;
    setTimeout(() => {
      this._out = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) this.close(); };
      this._key = e => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); anchor.focus(); } };
      document.addEventListener('pointerdown', this._out, true);
      document.addEventListener('keydown', this._key, true);
    });
    if (bind) bind(el);
    return el;
  },
  close() {
    if (!this.el) return;
    this.el.remove(); this.el = null;
    document.removeEventListener('pointerdown', this._out, true);
    document.removeEventListener('keydown', this._key, true);
  }
};

const Reg = {
  canEdit: () => can('vc.registrations', 'edit'),
  ord: x => x + (['th', 'st', 'nd', 'rd'][(x % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][x % 100] || 'th'),
  canImport: () => can('vc.registrations', 'import') || can('vc.import', 'import'),
  passChip(v, btn) {
    const k = v.passing, p = PASSING[k], pi = v.pass_info || {};
    const auto = !v.reg_passing && k;
    const tip = U.esc((auto ? 'Automatic: ' : 'Set by hand · automatic would be: ' + (PASSING[v.passing_auto] ? PASSING[v.passing_auto].label : '—') + ' · ') + (pi.why || ''));
    const inner = k === 'selling' ? `<span class="chip sm t-rose vc-sell" title="${tip}">${p.short}</span>`
      : p ? `<span class="chip sm t-${p.tone}${auto ? ' plain' : ''}" title="${tip}">${p.short}${auto ? `<em>${pi.brand ? 'yearly' : 'auto'}</em>` : ''}</span>` : `<span class="muted small" title="${tip}">—</span>`;
    return btn && Reg.canEdit() ? `<button type="button" class="rg-cellbtn" data-pass="${v.id}" title="${tip}">${inner}${icon('chevron')}</button>` : inner;
  },
  remarkChip(v, btn) {
    const t = REMARKS[v.reg_remark_tag];
    const inner = (t || v.reg_remark)
      ? `<span class="rg-remark">${t ? `<span class="chip sm rk t-${t.tone}">${t.label}</span>` : ''}${v.reg_remark ? `<span class="rg-rtext">${U.esc(v.reg_remark)}</span>` : ''}</span>`
      : `<span class="muted small">${btn && Reg.canEdit() ? 'Add remark' : '—'}</span>`;
    return btn && Reg.canEdit() ? `<button type="button" class="rg-cellbtn wide" data-remark="${v.id}" title="${v.reg_remark_at ? 'Last changed ' + U.esc(U.fmtTS(v.reg_remark_at)) + (v.reg_remark_by ? ' by ' + U.esc(v.reg_remark_by) : '') : 'Add a remark'}">${inner}</button>` : inner;
  },
  cardCell(v) {
    if (!v.card) return '<span class="muted">—</span>';
    return `<button type="button" class="rg-card" data-card="${v.card.id}" title="Download the registration card (expires ${U.esc(U.fmtDate(v.card.expiry_date) || '—')})">${icon('pdf')}<span>${v.card.expiry_date ? U.esc(U.fmtDate(v.card.expiry_date).slice(3)) : 'Card'}</span></button>`;
  },
  async save(v, data, quiet) {
    try {
      const x = await API.call('vc_save_reg_followup', { p_id: v.id, p_data: data });
      App.vehicleChanged(x);
      if (!quiet) Toast.ok('Saved', `${V.plate(x)} · ${V.name(x)}`);
      if (Drawer.id === v.id) Drawer.loadEvents();
      return x;
    } catch (e) {
      Toast.err('Not saved', /vc_save_reg_followup|schema cache/i.test(e.message) ? 'Run migrations/SQL_011.sql in Supabase first.' : e.message);
      return null;
    }
  },
  passMenu(anchor, v) {
    const pi = v.pass_info || {};
    const auto = v.passing_auto ? PASSING[v.passing_auto].label : 'unknown';
    const opts = [['auto', `Automatic`, `${auto} · ${pi.why || ''}`, 'slate'], ['required', PASSING.required.label, 'RTA inspection needed before renewal', 'rose'],
      ['not_required', PASSING.not_required.label, 'Renew without inspection', 'slate'], ['done', PASSING.done.label, 'Inspection passed for this renewal', 'green']];
    const cur = v.reg_passing || 'auto';
    Pop.open(anchor, `<div class="pop-h">Passing (RTA inspection)</div>${opts.map(([k, l, sub, t]) => `<button type="button" class="pop-opt ${cur === k ? 'on' : ''}" data-v="${k}"><i class="dot" style="background:var(--${t})"></i><span><b>${l}</b><small>${U.esc(sub)}</small></span>${cur === k ? icon('check') : ''}</button>`).join('')}
      <p class="pop-foot">The first ${U.esc(String(gen().passing_free_renewals))} renewals after the first registration need no passing; from then on it is required${gen().passing_every_year_brands ? ` (${U.esc(gen().passing_every_year_brands)}: every renewal)` : ''}. Clears itself when the registration is renewed.</p>`, el => {
      el.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', async () => { Pop.close(); if (b.dataset.v !== cur) await Reg.save(v, { passing: b.dataset.v }, true); }));
      (el.querySelector('.pop-opt.on') || el.querySelector('.pop-opt')).focus();
    });
  },
  remarkEditor(anchor, v) {
    let tag = v.reg_remark_tag || '';
    Pop.open(anchor, `<div class="pop-h">Remark · ${U.esc(V.plate(v))} ${U.esc(V.name(v))}</div>
      <div class="rk-quick">${Object.entries(REMARKS).map(([k, r]) => `<button type="button" class="chip rk t-${r.tone} ${tag === k ? 'on' : ''}" data-tag="${k}">${tag === k ? icon('check') : ''}${r.label}</button>`).join('')}</div>
      <textarea class="input" rows="2" maxlength="500" placeholder="Write your own remark (optional)…">${U.esc(v.reg_remark || '')}</textarea>
      <div class="pop-row"><small class="muted">Ctrl+Enter to save</small><span class="spacer"></span>
        ${(v.reg_remark_tag || v.reg_remark) ? '<button type="button" class="btn btn-xs" data-clear>Clear</button>' : ''}<button type="button" class="btn btn-xs btn-primary" data-save>${icon('check')}Save</button></div>`, el => {
      const ta = el.querySelector('textarea');
      const paint = () => el.querySelectorAll('[data-tag]').forEach(b => { const on = b.dataset.tag === tag; b.classList.toggle('on', on); b.innerHTML = PCRAed.mark((on ? icon('check') : '') + REMARKS[b.dataset.tag].label); });
      el.querySelectorAll('[data-tag]').forEach(b => b.addEventListener('click', () => { tag = tag === b.dataset.tag ? '' : b.dataset.tag; paint(); }));
      const go = async () => {
        const data = { tag, remark: ta.value.trim() };
        const p = REMARK_PASSING[tag];
        if (p && tag !== v.reg_remark_tag && p !== v.passing) data.passing = p;
        Pop.close(); await Reg.save(v, data, true);
      };
      el.querySelector('[data-save]').addEventListener('click', go);
      const cl = el.querySelector('[data-clear]'); if (cl) cl.addEventListener('click', async () => { Pop.close(); await Reg.save(v, { tag: '', remark: '' }, true); });
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } });
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    });
  },
  /** clicks inside any list that shows these cells */
  bindCells(el) {
    el.addEventListener('click', e => {
      const pb = e.target.closest('[data-pass]'), rb = e.target.closest('[data-remark]'), cb = e.target.closest('[data-card]');
      if (!pb && !rb && !cb) return;
      e.stopPropagation();
      if (cb) return Cards.download(+cb.dataset.card, e.ctrlKey || e.metaKey);
      const v = State.byId.get(+(pb || rb).dataset[pb ? 'pass' : 'remark']); if (!v) return;
      if (pb) Reg.passMenu(pb, v); else Reg.remarkEditor(rb, v);
    }, true);
  },
  monthKey(d) { return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}`; },
  shiftMonth(key, n) { const [y, m] = key.split('-').map(Number); return this.monthKey(new Date(y, m - 1 + n, 1)); },
  monthLabel(key) { const [y, m] = key.split('-').map(Number); return `${MONTHS_LONG[m - 1]} ${y}`; },
  relLabel(key) { const now = this.monthKey(new Date()); return key === now ? 'This month' : key === this.shiftMonth(now, -1) ? 'Previous month' : key === this.shiftMonth(now, 1) ? 'Next month' : ''; },
  inMonth(v, key) { return !!v.reg_expiry_date && U.isoDate(v.reg_expiry_date).slice(0, 7) === key; }
};

/* ---------- v80: fines summary — one row per vehicle, data from Traffic Fines, rentals and the fleet ---------- */
Views.summary = {
  f: 'fines',
  build(el) {
    el.innerHTML = `<div class="kpis vs-kpis" id="vsKpis"></div><div class="filter-chips vs-chips" id="vsChips"></div><div id="vsTable"></div>
      <p class="muted small vs-note">Fines: every fine on the vehicle from all Traffic Fines imports. <b>No contract</b>: not matched to any rental (PRS or Caryaati) — e.g. driven by a company driver. <b>Non-payable</b>: listed by Dubai Police as non-payable (black points transfer). <b>Unpaid</b>: not paid yet.</p>`;
    this.t = new DataTable($('#vsTable', el), {
      title: 'Vehicle fines summary', exportName: 'vehicle_fines_summary', rowKey: r => r.id, sort: { key: 'reg_expiry_date', dir: 'asc' }, pageSize: 100, psKey: 'vc_vs_ps', canExport: can('vc.reports', 'export') || can('vc.fleet', 'export'),
      columns: [
        { key: 'sr', label: 'SR', align: 'right', numeric: true, html: r => `<span class="muted">${r.sr}</span>` },
        { key: 'plate', label: 'Vehicle', get: v => `${v.plate} · ${V.title(v)}`, sortGet: v => (v.plate_code || '') + String(v.plate_no || '').padStart(8, '0'), xlabel: 'Plate',
          html: v => `${R.plate(v)}<span class="cell-sub">${U.esc(V.name(v))}${v.model_year ? ' ' + v.model_year : ''}</span>` },
        FleetCols.reg,
        { key: 'chassis_no', label: 'Chassis', html: r => r.chassis_no ? `<span class="mono small">${U.esc(r.chassis_no)}</span>` : '<span class="muted">—</span>' },
        { key: 'status', label: 'Current status', get: r => (STATUS[r.status] ? STATUS[r.status].label : r.status) + (r.rental ? ' · ' + r.rental.agreement_no : ''), html: r => `${R.status(r.status, true)}${r.rental ? `<span class="cell-sub">${U.esc(r.rental.agreement_no)} · ${U.esc(r.rental.customer || '')}</span>` : ''}` },
        { key: 'fines', label: 'Fines', align: 'right', numeric: true, html: r => r.fines ? `<b>${U.int(r.fines)}</b>` : '<span class="muted">0</span>' },
        { key: 'amount', label: 'Amount', align: 'right', type: 'num', numeric: true, sum: true, html: r => +r.amount ? `<span class="amt">AED ${U.money(r.amount)}</span>` : '<span class="muted">—</span>' },
        { key: 'nonpayable', label: 'Non-payable', align: 'right', numeric: true, html: r => r.nonpayable ? `<span class="chip sm t-violet">${r.nonpayable}</span>` : '<span class="muted">0</span>' },
        { key: 'no_contract', label: 'No contract', align: 'right', numeric: true, html: r => r.no_contract ? `<span class="chip sm t-amber" title="${r.no_contract_unpaid} unpaid">${r.no_contract}</span>` : '<span class="muted">0</span>' },
        { key: 'unpaid', label: 'Unpaid', align: 'right', numeric: true, html: r => r.unpaid ? `<b style="color:var(--rose)">${U.int(r.unpaid)}</b><span class="cell-sub">${PCRAed.amt(U.money(r.unpaid_amount))}</span>` : '<span class="muted">0</span>' },
        { key: 'unpaid_amount', label: 'Unpaid amount', type: 'num', hidden: true },
        { key: 'salik_unpaid', label: 'Salik unpaid', hidden: true, align: 'right', numeric: true, html: r => r.salik_unpaid ? U.int(r.salik_unpaid) : '<span class="muted">0</span>' }],
      onRowClick: r => Drawer.open(r.id), emptyText: 'No vehicle matches.'
    });
    $('#vsChips', el).addEventListener('click', e => { const c = e.target.closest('[data-vs]'); if (!c) return; this.f = c.dataset.vs; this.paint(el); });
  },
  async update(el) {
    if (!this.rows) $('#vsKpis', el).innerHTML = PCRAed.mark('<div class="card kpi"><div class="skeleton" style="height:46px"></div></div>'.repeat(5));
    try { const r = await API.call('vc_fines_summary', {}); this.rows = r.rows || []; this.at = r.at; }
    catch (e) { $('#vsKpis', el).innerHTML = PCRAed.mark(`<div class="card empty-state" style="grid-column:1/-1"><h3>Could not load</h3><p>${U.esc(/Could not find|does not exist|schema cache/i.test(e.message) ? 'Run migrations/SQL_052.sql in Supabase, then reload.' : e.message)}</p></div>`); return; }
    const by = new Map(State.vehicles.map(v => [v.id, v]));
    this.rows = this.rows.map((x, i) => { const base = by.get(x.id) || V.enrich(Object.assign({}, x, { reg_expiry_date: x.reg_expiry })), { status, ...rest } = x;
      return Object.assign({}, base, rest, { status: base.status || status, reg_expiry_date: x.reg_expiry, sr: i + 1 }); });
    const b = $('#nav [data-badge="summary"]'); if (b) { const n = this.rows.filter(x => x.no_contract_unpaid).length; b.textContent = n || ''; b.title = n ? `${n} vehicle(s) with unpaid fines not matched to a rental` : ''; }
    this.paint(el);
  },
  paint(el) {
    const R0 = this.rows || [], sum = k => R0.reduce((t, x) => t + Number(x[k] || 0), 0), soon = x => x.reg_expiry && (new Date(x.reg_expiry) - new Date()) / 864e5 <= gen().reg_alert_days;
    const F = { all: ['All vehicles', () => true], fines: ['With fines', x => x.fines > 0], unpaid: ['Unpaid', x => x.unpaid > 0], nocon: ['No contract', x => x.no_contract > 0], np: ['Non-payable', x => x.nonpayable > 0], reg: [`Registration ≤ ${gen().reg_alert_days} days`, x => soon(x) && x.fines > 0] };
    if (!F[this.f]) this.f = 'fines';
    $('#vsKpis', el).innerHTML = PCRAed.mark([
      Views.dashboard.kpi('t-orange', 'receipt', 'Total fines', U.int(sum('fines')), `${U.plural(R0.filter(x => x.fines).length, 'vehicle')}`),
      Views.dashboard.kpi('t-rose', 'coins', 'Amount', `<small>${PCRAed.SYM}</small>${U.compact(sum('amount'))}`, `unpaid AED ${U.money(sum('unpaid_amount'))}`),
      Views.dashboard.kpi('t-violet', 'alert', 'Non-payable', U.int(sum('nonpayable')), 'black points to transfer'),
      Views.dashboard.kpi('t-amber', 'users', 'No contract', U.int(sum('no_contract')), `${U.int(sum('no_contract_unpaid'))} unpaid · not matched to a rental`),
      Views.dashboard.kpi('t-sky', 'clock', 'Unpaid fines', U.int(sum('unpaid')), `${U.plural(R0.filter(x => x.unpaid).length, 'vehicle')}`)].join(''));
    $('#vsChips', el).innerHTML = PCRAed.mark(Object.entries(F).map(([k, [l, fn]]) => `<button class="fchip ${this.f === k ? 'active' : ''}" data-vs="${k}">${l}<i>${U.int(R0.filter(fn).length)}</i></button>`).join(''));
    this.t.setRows(R0.filter(F[this.f][1]).map((x, i) => Object.assign(x, { sr: i + 1 })));   // SR follows the list shown (registration expiry, soonest first)
  }
};

/* ---------- v111: who has each car now (Caryaati rentals file) · renewal notices · insurance update e-mail ---------- */
const RR_TONE = [[/^rented/i, 'blue'], [/^available/i, 'green'], [/maint/i, 'amber'], [/out of order/i, 'rose'], [/on ?hold|reserv/i, 'violet'], [/stolen/i, 'rose'], [/accident|repair/i, 'orange']];
const RegRent = {
  DAYS: 40, rows: [], byVeh: new Map(), byPlate: new Map(), file: null, loaded: false, p: null, missingSql: false,
  async load(force) {
    if (this.loaded && !force) return;
    if (this.p && !force) return this.p;
    this.p = API.call('vc_reg_rentals_get').then(r => {
      this.rows = r.rows || []; this.file = r.file && r.file.rows ? r.file : null; this.missingSql = false;
      this.byVeh = new Map(); this.byPlate = new Map();
      this.rows.forEach(x => { if (x.vehicle_id) this.byVeh.set(x.vehicle_id, x); this.byPlate.set(String(x.plate || '').toUpperCase(), x); });
    }).catch(e => { this.rows = []; this.missingSql = /vc_reg_rentals_get|schema cache|does not exist/i.test(e.message || ''); if (!this.missingSql) Toast.err('Rentals file could not be loaded', e.message); })
      .finally(() => { this.loaded = true; this.p = null; });
    return this.p;
  },
  raw(v) { return this.byVeh.get(v.id) || this.byPlate.get(((v.plate_code || '') + (v.plate_no || '')).toUpperCase()) || null; },
  /** v112: a row of the file counts only for a car whose registration in PRS is expired or due within 40 days.
   *  Caryaati lists cars it still thinks are due; those already renewed in PRS are ignored. */
  of(v) { const r = this.raw(v); return r && this.due(v, null) ? r : null; },
  renewed(v) { const r = this.raw(v); return !!r && !this.due(v, null); },
  rented: r => !!r && /^rented/i.test(r.status || '') && !!(r.customer || r.contract_no),
  tone(st) { const t = RR_TONE.find(([re]) => re.test(st || '')); return t ? t[1] : 'slate'; },
  /** due for renewal: expired, or expiring within 40 days (the vehicle's own expiry; the file's when the car is unknown) */
  due(v, r) { const d = v && v.reg_expiry_date ? v.reg_expiry_date : r && r.reg_expiry; if (!d) return false; return (new Date(U.isoDate(d) + 'T00:00:00') - new Date(new Date().toDateString())) / 864e5 <= this.DAYS; },
  text(v) { const r = this.of(v); return !r ? '' : this.rented(r) ? `CNo${r.contract_no || ''} ${r.customer || ''}`.trim() : (r.status || ''); },
  KIND: { notice: 'Notice', reminder: 'Reminder', final: 'Final reminder' },
  /** what to send next: the first notice, then reminders; the third and later is the final reminder */
  nextKind(r) { const n = (r.notices || []).length; return n === 0 ? 'notice' : n === 1 ? 'reminder' : 'final'; },
  agoDays(at) { return at ? Math.floor((Date.now() - new Date(at)) / 864e5) : null; },
  cell(v) {
    if (!this.loaded) return '<span class="skeleton" style="display:inline-block;width:120px;height:12px"></span>';
    const r = this.of(v);
    if (!r) return this.renewed(v) ? `<span class="muted small" title="${U.esc(`Caryaati still shows the registration expiring ${U.fmtDate(this.raw(v).reg_expiry) || '—'}; PRS has it renewed to ${U.fmtDate(v.reg_expiry_date) || '—'} — ignored`)}">Renewed in PRS</span>`
      : `<span class="muted small" title="${this.file ? (this.due(v, null) ? 'Not in the last rentals file' : 'Not due within ' + this.DAYS + ' days') : 'Upload the Caryaati rentals file'}">—</span>`;
    if (!this.rented(r)) return `<span class="chip sm t-${this.tone(r.status)} rr-st">${U.esc(r.status || '—')}</span>`;
    const hist = r.notices || [], last = hist[0], d = last ? this.agoDays(last.at) : null, follow = last && d >= 2;
    const tip = last ? `${this.KIND[last.kind] || 'Notice'} sent ${U.fmtTS(last.at)} by ${last.by || ''} (${last.via === 'email' ? 'e-mail' : 'WhatsApp'}) · ${hist.length} message${hist.length === 1 ? '' : 's'} · click to send ${this.KIND[this.nextKind(r)].toLowerCase()}` : 'Tell the customer about the registration renewal';
    const label = !last ? 'Notify' : follow ? 'Remind' : `${last.kind === 'notice' || !last.kind ? 'Sent' : last.kind === 'final' ? 'Final sent' : 'Reminded'}${hist.length > 1 ? ' ×' + hist.length : ''}`;
    return `<div class="rr-cell"><span class="rr-who" title="${U.esc(`Caryaati contract ${r.contract_no || '—'} · ${r.customer || ''}`)}"><b>CNo${U.esc(r.contract_no || '—')}</b> ${U.esc(r.customer || '')}</span>
      <button type="button" class="rr-nb ${!last ? 'new' : follow ? 'due' : 'ok'}" data-rrn="${v.id}" title="${U.esc(tip)}">${icon(!last ? 'bell' : follow ? 'clock' : 'check')}<span>${label}</span></button></div>`;
  },
  /** read the Caryaati rentals Excel: S.no., Vehicle, V.Status, Contract no, Customer, Mobile, Email, Registration Expiry Date */
  async read(file) {
    await Libs.load('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
    const hi = aoa.findIndex(r => r.some(c => norm(c) === 'vehicle') && r.some(c => /vstatus|status/.test(norm(c))));
    if (hi < 0) throw new Error('This is not the Caryaati rentals file (no “Vehicle” and “V.Status” columns).');
    const H = aoa[hi].map(norm), col = (...k) => H.findIndex(h => k.includes(h));
    const c = { veh: col('vehicle'), st: col('vstatus', 'status'), cn: col('contractno', 'contract'), cu: col('customer', 'customername'), mo: col('mobile', 'mobileno'), em: col('email'), ex: col('registrationexpirydate', 'registrationexpiry', 'regexpiry', 'expirydate') };
    const clean = x => String(x == null ? '' : x).replace(/\u00a0/g, ' ').trim();
    const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const date = x => {
      if (x instanceof Date && !isNaN(x)) return `${x.getFullYear()}-${U.pad(x.getMonth() + 1)}-${U.pad(x.getDate())}`;
      const s = clean(x); let m = /^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{4})$/.exec(s);
      if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${U.pad(MON[m[2].toLowerCase()])}-${U.pad(+m[1])}`;
      m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); if (m) return `${m[3]}-${U.pad(+m[2])}-${U.pad(+m[1])}`;
      m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? m[0] : null;
    };
    const rows = [];
    aoa.slice(hi + 1).forEach((r, i) => {
      const veh = clean(r[c.veh]); if (!veh) return;
      const pm = /\b([A-Za-z]{0,3})[ .-]?(\d{1,6})$/.exec(veh);
      rows.push({ row: i + 1, vehicle: veh, plate: pm ? (pm[1] + pm[2]).toUpperCase() : '', status: clean(r[c.st]), contract: c.cn >= 0 ? clean(r[c.cn]) : '', customer: c.cu >= 0 ? clean(r[c.cu]) : '',
        mobile: c.mo >= 0 ? clean(r[c.mo]) : '', email: c.em >= 0 ? clean(r[c.em]) : '', expiry: c.ex >= 0 ? date(r[c.ex]) : null });
    });
    if (!rows.length) throw new Error('No cars found in the file.');
    return rows;
  },
  async upload(file) {
    if (this.busy) return; this.busy = true;
    try {
      Toast.show('Reading the rentals file…');
      const rows = await this.read(file);
      const r = await API.call('vc_reg_rentals_save', { p_rows: rows, p_file: file.name });
      await this.load(true);
      const used = State.vehicles.filter(v => this.of(v)).length, ren = State.vehicles.filter(v => this.renewed(v)).length;
      Toast.ok(`Rentals file loaded · ${U.int(used)} cars due within ${this.DAYS} days`, `${ren ? `${U.int(ren)} already renewed in PRS are ignored. ` : ''}${r.unmatched ? `${r.unmatched} not in the fleet register. ` : ''}It replaces the previous file.`);
      if (Views.registrations.el && State.tables.reg) Views.registrations.update(Views.registrations.el);
    } catch (e) { Toast.err('Rentals file not loaded', /vc_reg_rentals|schema cache/i.test(e.message) ? 'Run migrations/SQL_077.sql in Supabase first.' : /WHERE clause/i.test(e.message) ? 'Run migrations/SQL_078.sql in Supabase first.' : e.message); }
    finally { this.busy = false; }
  },
  /* ----- the renewal notice ----- */
  info(v, r) {
    const cu = r.cust || {}, name = r.customer || cu.name || '';
    const plate = `${v.plate_code ? v.plate_code + '.' : ''}${v.plate_no || ''}` || r.plate;
    const make = `${(v.make || '').toUpperCase()} ${(v.model || '').toUpperCase()}`.trim() || r.vehicle;
    const exp = v.reg_expiry_date || r.reg_expiry;
    const d = exp ? new Date(U.isoDate(exp) + 'T00:00:00') : null;
    // v113: the contact of the last uploaded rentals file comes first (it is the newest); the Customers Base fills gaps
    const waOk = n => { const p = global.PCR.Contact.phone(n); return p.ok ? p.num : ''; };
    const fileWa = String(r.mobile || '').replace(/\D/g, ''), fileMail = /@/.test(r.email || '') ? r.email.trim() : '';
    return { name, first: String(name).toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase()).split(' ').slice(0, 2).join(' '), plate, make, year: v.model_year || '',
      due: d ? `${U.pad(d.getDate())}/${MONTHS_LONG[d.getMonth()].slice(0, 3)}/${d.getFullYear()}` : '—', expired: d ? d < new Date(new Date().toDateString()) : false,
      days: d ? Math.round((d - new Date(new Date().toDateString())) / 864e5) : null,
      email: U.emailTo(r.fixMail || fileMail || cu.email || ''), wa: r.fixWa || waOk(fileWa) || waOk(cu.whatsapp) || waOk(cu.mobile) || fileWa || String(cu.whatsapp || cu.mobile || '').replace(/\D/g, ''),
      waFrom: r.fixWa ? 'corrected' : waOk(fileWa) ? 'rentals file' : waOk(cu.whatsapp) || waOk(cu.mobile) || !fileWa ? 'Customers Base' : 'rentals file', cid: r.customer_id || cu.id || null, mailFrom: fileMail ? 'rentals file' : 'Customers Base',
      ref: `CNo${r.contract_no || ''} ${String(name).toUpperCase()}`.trim(), exp };
  },
  /** the message for each step: notice, reminder, final reminder */
  words(i, kind) {
    const when = i.expired ? `expired on *${i.due}*` : `is due for renewal on *${i.due}*`;
    if (kind === 'reminder') return { head: 'Reminder from Premium Car Rentals', title: 'Reminder: registration renewal', subj: 'Reminder: RTA registration renewal',
      lines: [`This is a kind reminder that the RTA registration of your vehicle *${i.make} ${i.plate}* ${when}.`, 'We have not received your preferred date and time yet. Kindly let us know when we can exchange the car for you.'] };
    if (kind === 'final') return { head: 'Final reminder from Premium Car Rentals', title: 'Final reminder: registration renewal', subj: 'Final reminder: RTA registration renewal',
      lines: [`The RTA registration of your vehicle *${i.make} ${i.plate}* ${when}. A vehicle must not be driven without a valid registration.`, 'Please contact us *today* to arrange the exchange of the car.'] };
    return { head: 'Greetings from Premium Car Rentals', title: 'Your vehicle is due for registration renewal', subj: 'RTA registration renewal',
      lines: [`The RTA registration of your vehicle *${i.make} ${i.plate}* ${when}. To renew it we need to exchange the car for a short time — you will get another car in the meantime.`, 'Kindly let us know the *date and time* that suit you, and where you would like the exchange to take place.'] };
  },
  waText(v, r, kind = 'notice') {
    const i = this.info(v, r), w = this.words(i, kind), sg = global.PCRMailSig && global.PCRMailSig.cached && global.PCRMailSig.cached();
    return [`*${w.head}*`, '', `Dear ${i.first || 'Customer'},`, ...w.lines, '',
      `✦ Ref: ${i.ref}`, `✦ Vehicle: ${i.make} ${i.year} ${i.plate}`.replace(/\s+/g, ' '), `✦ Reg. due: ${i.due}`, '',
      'Thank you.', (sg && sg.full_name ? `${sg.full_name} – ` : '') + 'Premium Car Rentals'].join('\n');
  },
  mail(v, r, kind = 'notice') {
    const i = this.info(v, r), w = this.words(i, kind), Sig = global.PCRMailSig, D = global.RaDocs;
    return { subject: `${w.subj} – ${i.make} ${i.plate} (CNo${r.contract_no || ''})`,
      html: D.mailCard({ first: i.first, title: w.title, chip: `${i.make} ${i.plate}`, intro: w.lines,
        cards: [{ title: 'Details', rows: [['Reference', i.ref], ['Vehicle', `${i.make} ${i.year} ${i.plate}`.replace(/\s+/g, ' ')], ['Registration due', i.due, 'color:#D7141A;font-weight:600;']] }],
        paras: ['You can simply reply to this e-mail, or call / WhatsApp us on +971 4 360 9991.'], sign: Sig && Sig.sign ? Sig.sign() : null }) };
  },
  async logo() { if (this._logo) return this._logo; try { const b = new Uint8Array(await (await fetch(global.PCR.Brand.pcr)).arrayBuffer()); this._logo = [{ cid: 'pcrlogo', mime: 'image/png', name: 'pcr_logo.png', b64: Cards.bytesToB64(b) }]; } catch (e) { this._logo = []; } return this._logo; },
  async openEml(name, eml) {
    const n = String(name).replace(/[\\/:*?"<>|]/g, '_').slice(0, 100) + '.eml', blob = new Blob([eml], { type: 'message/rfc822' });
    let opened = false; try { const r = await fetch('http://127.0.0.1:8765/open?name=' + encodeURIComponent(n), { method: 'POST', body: blob }); opened = r.ok; } catch (e) { opened = false; }
    if (!opened) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    return opened;
  },
  notifyPop(anchor, v) {
    const r = this.of(v); if (!r) return;
    const i = this.info(v, r), hist = r.notices || [], waP = global.PCR.Contact.phone(i.wa);
    let kind = this.nextKind(r);
    const html = () => `<div class="pop-h">Registration renewal · ${U.esc(i.make)} ${U.esc(i.plate)}</div>
      <div class="rr-pop">
        <div class="rr-ph"><b>${U.esc(i.ref)}</b><span class="chip sm ${i.expired ? 't-rose' : 't-amber'}">${i.expired ? 'Expired' : 'Due'} ${U.esc(i.due)}${i.days != null && !i.expired ? ` · ${i.days}d` : ''}</span></div>
        <div class="rr-seg" role="tablist">${Object.entries(this.KIND).map(([k, l]) => `<button type="button" data-rrk="${k}" class="${k === kind ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="rr-acts">
          <button type="button" class="rr-act wa" data-rrv="whatsapp">${icon('whatsapp')}<span><b>WhatsApp</b><small>${i.wa ? (waP.ok ? U.esc(global.PCR.Contact.show(i.wa)) + ' · ' + i.waFrom : `<span class="ct-wrongtxt">${global.PCR.Contact.html(i.wa, waP)}</span> — ${U.esc(waP.why)} · press to correct`) : 'No mobile number · press to add it'}</small></span>${icon('send')}</button>
          <button type="button" class="rr-act ml" data-rrv="email">${icon('mail')}<span><b>E-mail</b><small>${i.email ? U.esc(i.email) + ' · ' + i.mailFrom : 'No e-mail address · press to add it'}</small></span>${icon('send')}</button>
        </div>
        ${hist.length ? `<div class="rr-hist"><div class="rr-hh">Sent (${hist.length})</div>${hist.slice(0, 5).map(h => `<span>${icon(h.via === 'email' ? 'mail' : 'whatsapp')}<b>${this.KIND[h.kind] || 'Notice'}</b><em>${U.esc(U.fmtTS(h.at))} · ${U.esc(h.by || '')}</em></span>`).join('')}</div>` : ''}
      </div>`;
    Pop.open(anchor, html(), el => {
      el.classList.add('rr-popw');
      el.addEventListener('click', async e => {
        const k = e.target.closest('[data-rrk]'); if (k) { kind = k.dataset.rrk; el.querySelectorAll('[data-rrk]').forEach(b => b.classList.toggle('on', b === k)); return; }
        const b = e.target.closest('[data-rrv]'); if (b && !b.disabled) { Pop.close(); await this.send(v, r, b.dataset.rrv, kind); }
      });
    });
  },
  async send(v, r, via, kind = 'notice') {
    const i = this.info(v, r), CT = global.PCR.Contact, who = { customerId: i.cid, name: i.name, number: i.wa, email: i.email, where: 'Registration renewal' };
    const to = await (via === 'whatsapp' ? CT.whatsapp(who) : CT.email(who)); if (!to) return;   // v118: a wrong number / address is corrected first
    if (via === 'whatsapp') { if (to !== i.wa) r.fixWa = to; i.wa = to; CT.open(to, this.waText(v, r, kind)); }
    else {
      if (to !== i.email) r.fixMail = to; i.email = to;
      try {
        if (global.PCRMailSig) await global.PCRMailSig.get();
        const m = this.mail(v, r, kind);
        const eml = global.RaDocs.eml({ to: i.email, subject: m.subject, html: m.html }, await this.logo(), []);
        const opened = await this.openEml(`${this.KIND[kind]} registration renewal ${i.plate} CNo${r.contract_no || ''}`, eml);
        Toast.ok(opened ? 'The e-mail is open in Outlook — check it and press Send.' : 'The e-mail was downloaded (.eml) — open it to send from Outlook.');
      } catch (e) { return Toast.err('The e-mail could not be prepared', e.message); }
    }
    try { await API.call('vc_reg_notice_log', { p_items: [{ vehicle_id: v.id, plate: r.plate, contract_no: r.contract_no, customer: i.name, via, kind, to: via === 'email' ? i.email : '+' + i.wa, reg_expiry: i.exp ? U.isoDate(i.exp) : '' }] }); } catch (e) { Toast.warn('Sent, but not logged', e.message); }
    r.notices = [{ via, kind, at: new Date().toISOString(), by: State.user && State.user.username || '' }, ...(r.notices || [])];
    if (Views.registrations.el) State.tables.reg.render();
  }
};

/* insurance update e-mail: chosen cars → table + their registration cards attached */
const Ins = {
  KEY: 'vc_ins_mail2',   // v113: new defaults (BMS); a change made in the e-mail is remembered on this PC
  TO: "'BMS Motor Fleet' <motorfleet@bmsmasaood.com>",
  CC: "'Alisha Pancha' <alisha.pancha@bmsmasaood.com>; 'Mahesh Chittral' <mahesh.chittral@bmsmasaood.com>; 'Motor Department' <motordxb@bmsmasaood.com>; 'Jaxil Dsilva' <jaxil.dsilva@bmsmasaood.com>; 'BMS Motor Fleet' <motorfleet@bmsmasaood.com>",
  defaults() { let d = {}; try { d = JSON.parse(localStorage.getItem(this.KEY) || '{}'); } catch (e) { d = {}; } return { to: d.to || this.TO, cc: d.cc != null ? d.cc : this.CC }; },
  subject() { const d = new Date(); return `Insurance Update for Registration Renewals ${MONTHS_LONG[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`; },
  d8: x => { if (!x) return '—'; const d = new Date(U.isoDate(x) + 'T00:00:00'); return `${U.pad(d.getDate())}/${U.pad(d.getMonth() + 1)}/${d.getFullYear()}`; },
  plate: v => `${v.plate_code ? v.plate_code + '.' : ''}${v.plate_no || ''}`,
  async open(ids) {
    const list = ids.map(id => State.byId.get(+id)).filter(Boolean);
    if (!list.length) return Toast.warn('Choose the vehicles first', 'Tick the cars in the list.');
    let hist = []; try { hist = await API.call('vc_ins_emails'); } catch (e) { hist = []; }
    const d = this.defaults(), noCard = list.filter(v => !v.card);
    Modal.open({
      title: 'Insurance update e-mail', sub: `${U.plural(list.length, 'vehicle')} · the registration card of each car is attached`, size: 'wide',
      body: `<div class="ins-form">
          <label class="field wide"><span>To</span><input class="input" id="insTo" value="${U.esc(d.to)}" placeholder="insurance company e-mail"></label>
          <label class="field wide"><span>CC <small>separate with ;</small></span><textarea class="input" id="insCc" rows="2">${U.esc(d.cc)}</textarea></label>
          <label class="field wide"><span>Subject</span><input class="input" id="insSub" value="${U.esc(this.subject())}"></label></div>
        <div class="ins-list"><table class="ins-t"><thead><tr><th>Plate</th><th>Model</th><th>Reg</th><th>Expiry</th><th>Year</th><th>Chassis</th><th>Card</th></tr></thead><tbody>
          ${list.map(v => `<tr><td><b>${U.esc(this.plate(v))}</b></td><td>${U.esc(`${v.make || ''} ${v.model || ''}`.toUpperCase().trim())}</td><td>${this.d8(v.reg_issue_date)}</td><td>${this.d8(v.reg_expiry_date)}</td><td>${U.esc(v.model_year || '')}</td><td class="mono small">${U.esc(v.chassis_no || '')}</td>
            <td>${v.card ? `<span class="chip sm t-green">${icon('pdf')}${U.esc(U.fmtDate(v.card.expiry_date) || 'Card')}</span>` : '<span class="chip sm t-rose">No card</span>'}</td></tr>`).join('')}</tbody></table></div>
        ${noCard.length ? `<div class="notice amber">${icon('alert')}<span>${U.plural(noCard.length, 'car')} without a registration card (${U.esc(noCard.map(v => this.plate(v)).join(', '))}) — the e-mail goes without ${noCard.length === 1 ? 'it' : 'them'}. Upload the cards in Import &amp; update first if needed.</span></div>` : ''}
        ${hist.length ? `<details class="ins-hist"><summary>${icon('history')}Sent before (${hist.length})</summary>${hist.slice(0, 12).map(h => `<div class="ins-h"><span><b>${U.esc(U.fmtTS(h.sent_at))}</b> · ${U.esc(h.sent_by || '')} · ${U.esc((h.plates || []).join(', '))}</span><button type="button" class="btn btn-xs" data-resend="${h.id}">${icon('refresh')}Use these cars</button></div>`).join('')}</details>` : ''}`,
      foot: `<span class="muted small">Opens in Outlook (or downloads as .eml) for you to check and send.</span><span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="insGo">${icon('mail')}Prepare the e-mail</button>`,
      onOpen: m => {
        m.querySelectorAll('[data-resend]').forEach(b => b.addEventListener('click', () => { const h = hist.find(x => String(x.id) === b.dataset.resend); if (!h) return; Modal.close(); this.open(h.vehicle_ids); }));
        $('#insGo', m).addEventListener('click', async () => {
          const btn = $('#insGo', m), to = $('#insTo', m).value.trim(), cc = $('#insCc', m).value.trim(), subject = $('#insSub', m).value.trim() || this.subject();
          if (!to) { Toast.warn('Enter the To address'); $('#insTo', m).focus(); return; }
          btn.disabled = true; btn.innerHTML = PCRAed.mark(`<span class="spinner sm"></span>Attaching ${U.plural(list.length - noCard.length, 'card')}…`);
          try {
            const files = [];
            for (const v of list) if (v.card) { const { bytes } = await Cards.build(v.card.id); files.push({ name: Cards.fileName(v.card, v), mime: 'application/pdf', bytes }); }
            await this.send({ to, cc, subject, list, files });
            try { localStorage.setItem(this.KEY, JSON.stringify({ to, cc })); } catch (e) { /* private mode */ }
            Modal.close();
          } catch (e) { Toast.err('The e-mail could not be prepared', e.message); btn.disabled = false; btn.innerHTML = PCRAed.mark(`${icon('mail')}Prepare the e-mail`); }
        });
      }
    });
  },
  async send({ to, cc, subject, list, files }) {
    const Sig = global.PCRMailSig, D = global.RaDocs, p = Sig ? await Sig.get() : null;
    const html = D.letterHtml({ hello: 'Good day!', paras: ['Hope this email finds you well.', 'We would like to request you to update the insurance of the below vehicles from today\'s date.'],
      table: { head: ['Plate', 'Model', 'Reg', 'Expiry', 'Year', 'Chassis'], mono: [5], rows: list.map(v => [this.plate(v), `${v.make || ''} ${v.model || ''}`.toUpperCase().trim(), this.d8(v.reg_issue_date), this.d8(v.reg_expiry_date), String(v.model_year || ''), v.chassis_no || '']) },
      after: ['Please let us know if you need anything else or have question.'],
      sign: { name: (p && p.full_name) || 'Premium Car Rentals', lines: [p && p.title, p && p.phone ? 'Mobile: ' + p.phone : '', 'Office: ' + D.CO.phone, p && p.email ? 'Email: ' + p.email : '', 'Website: ' + D.CO.web] } });
    // addresses are separated by ";" ('Name' <a@b> → "Name" <a@b>, as Outlook writes it)
    const split = s => s.split(/[;\n]+/).map(x => x.trim().replace(/^'([^']*)'\s*</, '"$1" <')).filter(Boolean);
    const eml = D.eml({ to: split(to).join(', '), cc: split(cc), subject, html }, await RegRent.logo(), files);
    const opened = await RegRent.openEml(subject, eml);
    Toast.ok(opened ? 'The e-mail is open in Outlook — check it and press Send.' : 'The e-mail was downloaded (.eml) — open it to send from Outlook.', `${U.plural(files.length, 'registration card')} attached`);
    try { await API.call('vc_ins_email_log', { p_data: { to, cc, subject, vehicle_ids: list.map(v => v.id), plates: list.map(v => this.plate(v)) } }); } catch (e) { Toast.warn('Prepared, but not logged', e.message); }
  }
};

Views.registrations = {
  build(el) {
    el.innerHTML = PCRAed.mark(`<div class="notice" style="margin-bottom:12px">${icon('info')}<span><b>Renewing registrations:</b> after renewing at RTA, upload the <b>Report Of Vehicles</b> and the <b>registration cards PDF</b> in <a href="#/import">Import &amp; update</a>. Renewed cars leave this list, and their passing &amp; remarks are cleared (kept in the vehicle history), so they start fresh for the next renewal.</span></div>
      <div class="rg-bar"><div class="filter-chips" id="rgChips"></div><div class="rg-month" id="rgMonth"></div></div>
      <div class="rr-info" id="rgRentInfo"></div>
      <div id="rgTable"></div>`);
    $('#rgChips', el).addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { State.ui.reg.chip = c.dataset.chip; State.ui.reg.month = null; this.update(el); } });
    $('#rgMonth', el).addEventListener('click', e => {
      const b = e.target.closest('[data-mstep],[data-mset]'); if (!b) return;
      const now = Reg.monthKey(new Date()), cur = State.ui.reg.month || now;
      State.ui.reg.month = b.dataset.mstep ? Reg.shiftMonth(cur, +b.dataset.mstep)
        : b.dataset.mset === 'this' ? now : b.dataset.mset === 'prev' ? Reg.shiftMonth(now, -1) : b.dataset.mset === 'next' ? Reg.shiftMonth(now, 1) : b.dataset.mset;
      $$('.dd.open').forEach(d => d.classList.remove('open'));
      this.update(el);
    });
    const tools = Reg.canImport() ? `<label class="btn btn-sm" title="Upload the registration cards PDF from RTA">${icon('upload')}Import cards<input type="file" accept="application/pdf,.pdf" id="rgCardFile" hidden></label>` : ''
    const tools2 = tools + (Reg.canEdit() ? `<label class="btn btn-sm" title="Caryaati rentals Excel: Vehicle, V.Status, Contract no, Customer, Mobile, Email, Registration Expiry Date — a new file replaces the previous one">${icon('upload')}Upload rentals<input type="file" accept=".xlsx,.xls,.csv" id="rgRentFile" hidden></label>` : '');
    State.tables.reg = new DataTable($('#rgTable', el), {
      title: 'Registrations', exportName: 'vehicle_registrations', rowKey: v => v.id, sort: { key: 'reg_expiry_date', dir: 'asc' }, toolbar: tools2, pageSize: 100000, psKey: 'vc_reg_ps',
      selectable: true, bulk: `<button class="btn btn-xs btn-primary" data-insmail>${icon('shield')}Insurance update e-mail</button>`,
      columns: [FleetCols.plate, FleetCols.vehicle, FleetCols.chassis, FleetCols.status,
        { key: 'reg_issue_date', label: 'First registered', type: 'date', xlabel: 'First registration', html: v => v.reg_issue_date ? `${U.fmtDate(v.reg_issue_date)}${v.pass_info && v.pass_info.n > 0 ? `<span class="cell-sub">${Reg.ord(v.pass_info.n)} renewal</span>` : ''}` : '<span class="muted">—</span>', sortGet: v => U.isoDate(v.reg_issue_date) || '9999' },
        { key: 'rr', label: 'Rented to / status', get: v => RegRent.text(v), html: v => RegRent.cell(v), sortGet: v => { const r = RegRent.of(v); return r ? (RegRent.rented(r) ? '0' : '1' + (r.status || '')) + (r.customer || '') : '9'; }, xlabel: 'Caryaati: contract & customer / status' },
        FleetCols.reg,
        { key: 'reg_days', label: 'Days left', align: 'right', numeric: true, html: v => v.reg_days == null ? '—' : `<b style="color:${v.reg_days < 0 ? 'var(--rose)' : v.reg_days <= gen().reg_alert_days ? 'var(--amber)' : 'inherit'}">${v.reg_days}</b>` },
        { key: 'passing', label: 'Passing', get: v => v.passing ? PASSING[v.passing].label + (v.reg_passing ? '' : ' (auto)') : '', html: v => Reg.passChip(v, true), sortGet: v => ({ selling: -1, required: 0, done: 2, not_required: 3 })[v.passing] ?? 4 },
        { key: 'reg_remark', label: 'Remarks', get: v => [REMARKS[v.reg_remark_tag] && REMARKS[v.reg_remark_tag].label, v.reg_remark].filter(Boolean).join(' — '), html: v => Reg.remarkChip(v, true), sortGet: v => (v.reg_remark_tag ? Object.keys(REMARKS).indexOf(v.reg_remark_tag) : 9) + (v.reg_remark || '') },
        { key: 'card', label: 'Card', get: v => v.card ? 'Yes · exp ' + (U.fmtDate(v.card.expiry_date) || '') : 'No', html: v => Reg.cardCell(v), sortGet: v => v.card ? v.card.expiry_date || '1' : '' },
        { key: 'insurance_company', label: 'Insurance', html: v => `<span class="rg-ins" title="${U.esc(v.insurance_company || '')}">${U.esc(v.insurance_company || '—')}</span>${v.insurance_expiry ? `<span class="cell-sub">to ${U.fmtDate(v.insurance_expiry)}</span>` : ''}` },
        { key: 'mortgaged_by', label: 'Mortgaged by', html: v => v.mortgaged_by ? U.esc(v.mortgaged_by) : '<span class="muted">—</span>' },
        FleetCols.fines, { key: 'fines_count', label: 'No. of fines', hidden: true }],
      onRowClick: v => { Drawer.tab = 'registration'; Drawer.open(v.id); Drawer.tab = 'registration'; Drawer.render(); }
    });
    Reg.bindCells($('#rgTable', el));
    this.el = el;
    $('#rgTable', el).addEventListener('click', e => {
      const n = e.target.closest('[data-rrn]'); if (n) { e.stopPropagation(); const v = State.byId.get(+n.dataset.rrn); if (v) RegRent.notifyPop(n, v); return; }
      if (e.target.closest('[data-insmail]')) Ins.open([...State.tables.reg.sel]);
    }, true);
    const rf = $('#rgRentFile', el);
    if (rf) rf.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) RegRent.upload(f); });
    if (global.PCRMailSig) global.PCRMailSig.get();
    RegRent.load().then(() => { if (State.tables.reg) this.update(el); });
    const cf = $('#rgCardFile', el);
    if (cf) cf.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; location.hash = '#/import'; setTimeout(() => Views.import.read(f), 60); });
  },
  update(el) {
    const act = V.active(), c = State.ui.reg.chip || 'attention', month = State.ui.reg.month;
    const attn = v => v.reg_state === 'expired' || v.reg_state === 'due';
    const chips = [['attention', 'Needs attention', act.filter(attn).length, 'rose'], ['expired', 'Expired', act.filter(v => v.reg_state === 'expired').length, 'rose'],
      ['due', `Due ≤ ${gen().reg_alert_days} days`, act.filter(v => v.reg_state === 'due').length, 'amber'], ['ok', 'Valid', act.filter(v => v.reg_state === 'ok').length, 'green'],
      ['none', 'No date', act.filter(v => v.reg_state === 'none').length, 'slate'],
      ['passing', 'Passing required', act.filter(v => attn(v) && v.passing === 'required').length, 'orange'],
      ['selling', 'Selling cycle', act.filter(v => v.passing === 'selling').length, 'rose'],
      ['notify', `Rented · due ≤ ${RegRent.DAYS} days`, act.filter(v => RegRent.rented(RegRent.of(v)) && RegRent.due(v, RegRent.of(v))).length, 'blue'],
      ['remarks', 'With remarks', act.filter(v => v.reg_remark_tag || v.reg_remark).length, 'violet'],
      ['nocard', 'No card', act.filter(v => !v.card).length, 'slate'],
      ['fines', 'With fines', act.filter(v => +v.fines_amount > 0).length, 'orange'],
      ['mortgaged', 'Mortgaged', act.filter(v => v.mortgaged_by).length, 'violet'], ['all', 'Active fleet', act.length, 'indigo']];
    $('#rgChips', el).innerHTML = PCRAed.mark(chipsHtml(chips, month ? null : c));
    const fi = RegRent.file, ri = $('#rgRentInfo', el);
    if (ri) ri.innerHTML = PCRAed.mark(!RegRent.loaded ? '' : RegRent.missingSql ? `${icon('alert')}<span>Run <b>migrations/SQL_077.sql</b> in Supabase to see who has each car (Caryaati rentals file).</span>`
      : fi ? (() => { const all = State.vehicles.filter(v => RegRent.raw(v)), used = all.filter(v => RegRent.of(v)), ren = all.length - used.length, unk = RegRent.rows.filter(x => !x.vehicle_id).length;
          return `${icon('car')}<span><b>Rentals file:</b> ${U.esc(fi.name || '')} · ${U.int(fi.rows)} cars · uploaded ${U.esc(U.fmtTS(fi.at))}${fi.by ? ' by ' + U.esc(fi.by) : ''} · <b>${U.int(used.length)}</b> expired or due within ${RegRent.DAYS} days in PRS (customer shown, can be notified)${ren ? ` · ${U.int(ren)} already renewed in PRS — ignored` : ''}${unk ? ` · ${U.int(unk)} not in the fleet register` : ''}.</span>`; })()
      : `${icon('car')}<span>Upload the <b>Caryaati rentals file</b> (Upload rentals) to see the customer or status of each car, and to tell customers about the renewal.</span>`);
    // month picker: ‹ [This month ▾] ›
    const now = Reg.monthKey(new Date()), mk = month || now;
    const count = key => act.filter(v => Reg.inMonth(v, key)).length;
    const list = [-2, -1, 0, 1, 2, 3, 4, 5].map(n => Reg.shiftMonth(now, n));
    $('#rgMonth', el).classList.toggle('on', !!month);
    $('#rgMonth', el).innerHTML = PCRAed.mark(`<button type="button" class="icon-btn rg-step" data-mstep="-1" title="Previous month">${icon('chevron')}</button>
      <div class="dd" data-dd><button type="button" class="btn btn-sm rg-mbtn" title="Registrations expiring in a month">${icon('calendar')}<span>${month ? (Reg.relLabel(mk) ? `${Reg.relLabel(mk)} · ` : '') + Reg.monthLabel(mk) : 'This month'}</span><i>${U.int(count(mk))}</i>${icon('chevron', 'chev')}</button>
        <div class="dd-menu rg-mmenu">
          <button type="button" data-mset="this">${icon('calendar')}This month<small>${U.int(count(now))}</small></button>
          <button type="button" data-mset="prev">${icon('history')}Previous month<small>${U.int(count(Reg.shiftMonth(now, -1)))}</small></button>
          <button type="button" data-mset="next">${icon('arrow-right')}Next month<small>${U.int(count(Reg.shiftMonth(now, 1)))}</small></button>
          <div class="dd-sep"></div>
          ${list.map(k => `<button type="button" data-mset="${k}" class="${month === k ? 'on' : ''}"><span class="mm">${Reg.monthLabel(k)}</span><small>${U.int(count(k))}</small></button>`).join('')}
        </div></div>
      <button type="button" class="icon-btn rg-step next" data-mstep="1" title="Next month">${icon('chevron')}</button>`);
    let rows = act, title;
    if (month) { rows = act.filter(v => Reg.inMonth(v, month)); title = 'Expiring in ' + Reg.monthLabel(month); }
    else {
      if (c === 'attention') rows = act.filter(attn);
      else if (['expired', 'due', 'ok', 'none'].includes(c)) rows = act.filter(v => v.reg_state === c);
      else if (c === 'passing') rows = act.filter(v => attn(v) && v.passing === 'required');
      else if (c === 'selling') rows = act.filter(v => v.passing === 'selling');
      else if (c === 'notify') rows = act.filter(v => RegRent.rented(RegRent.of(v)) && RegRent.due(v, RegRent.of(v)));
      else if (c === 'remarks') rows = act.filter(v => v.reg_remark_tag || v.reg_remark);
      else if (c === 'nocard') rows = act.filter(v => !v.card);
      else if (c === 'fines') rows = act.filter(v => +v.fines_amount > 0);
      else if (c === 'mortgaged') rows = act.filter(v => v.mortgaged_by);
      title = chips.find(x => x[0] === c)[1];
    }
    const t = State.tables.reg; t.o.title = 'Registrations - ' + title; t.o.exportName = 'vehicle_registrations_' + (month || c);
    t.setRows(rows);
  }
};

/* ------------------------------ Salik ------------------------------ */
Views.salik = {
  build(el) {
    el.innerHTML = PCRAed.mark(`<div class="section-head"><div><h2>Salik tags</h2><p>Type a tag ID in the row and press Enter. One tag per vehicle. <b>No tag = no new rental.</b></p></div><span class="spacer"></span>
        ${can('vc.reports', 'view') ? `<button class="btn btn-sm" id="skRep">${icon('pdf')}Compliance report</button>` : ''}
        ${can('vc.salik', 'import') ? `<label class="btn btn-sm btn-primary" title="Salik “Vehicle and Tag List” Excel">${icon('upload')}Upload Salik list<input type="file" id="skFile" accept=".xls,.xlsx,.csv" hidden></label><button class="btn btn-sm" id="skPaste">${icon('list')}Paste a list</button>` : ''}</div>
      <div id="skSum" class="rx-sum"></div><div class="filter-chips" id="skChips"></div><div id="skTable"></div>`);
    const rp = $('#skRep', el); if (rp) rp.addEventListener('click', () => this.report());
    $('#skChips', el).addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { State.ui.salik.chip = c.dataset.chip; this.update(el); } });
    const p = $('#skPaste', el); if (p) p.addEventListener('click', () => this.paste());
    const sf = $('#skFile', el);
    if (sf) sf.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; location.hash = '#/import'; setTimeout(() => Views.import.read(f), 60); });
    State.tables.salik = new DataTable($('#skTable', el), {
      title: 'Salik tags', exportName: 'salik_tags', rowKey: v => v.id, sort: { key: 'plate', dir: 'asc' },
      columns: [FleetCols.plate, FleetCols.vehicle, FleetCols.chassis, FleetCols.status,
        { key: 'salik_tag_id', label: 'Salik tag ID', html: v => inlineInput(v, 'salik_tag_id', 'text', 150) },
        { key: 'salik_account_no', label: 'Account No', html: v => inlineInput(v, 'salik_account_no', 'text', 130) },
        { key: 'salik_tag_date', label: 'Tag date', type: 'date', html: v => U.fmtDate(v.salik_tag_date) || '—' }],
      onRowClick: v => { Drawer.open(v.id); Drawer.tab = 'salik'; Drawer.render(); }
    });
    bindInline($('#skTable', el));
  },
  update(el) {
    const all = State.vehicles, act = V.active(), c = State.ui.salik.chip || 'all';
    const no = act.filter(v => !v.salik_tag_id), free = no.filter(v => (v.status_db || v.status) === 'available'), box = (l, n, t, x) => `<div class="rx-n ${t ? 't-' + t : ''}"><small>${l}</small><b>${U.int(n)}</b>${x ? `<span>${x}</span>` : ''}</div>`;
    $('#skSum', el).innerHTML = PCRAed.mark(box('Active vehicles', act.length) + box('With a Salik tag', act.length - no.length, 'green', act.length ? Math.floor((act.length - no.length) / act.length * 100) + '%' : '') + box('Salik tag missing', no.length, no.length ? 'rose' : 'green') + box('Available, but blocked from rental', free.length, free.length ? 'amber' : 'green') + box('On rental without a tag', no.filter(v => v.status === 'rented').length, '', 'the rental goes on as it is'));
    const chips = [['all', 'Active fleet', act.length, 'indigo'], ['missing', 'No tag', act.filter(v => !v.salik_tag_id).length, 'amber'], ['has', 'Tagged', act.filter(v => v.salik_tag_id).length, 'green'],
      ['off', 'Off-fleet with a tag', all.filter(v => !v.active && v.salik_tag_id).length, 'rose']];
    $('#skChips', el).innerHTML = PCRAed.mark(chipsHtml(chips, c));
    const rows = c === 'missing' ? act.filter(v => !v.salik_tag_id) : c === 'has' ? act.filter(v => v.salik_tag_id) : c === 'off' ? all.filter(v => !v.active && v.salik_tag_id) : act;
    State.tables.salik.setRows(rows);
  },
  /** the compliance report: figures on top, every active car without a tag below */
  async report() {
    await Libs.load('pdf');
    const act = V.active(), no = act.filter(v => !v.salik_tag_id), free = no.filter(v => (v.status_db || v.status) === 'available').length;
    const cols = [{ key: 'plate', label: 'Plate' }, { key: 'name', label: 'Vehicle' }, { key: 'chassis_no', label: 'Chassis No' }, { key: 'st', label: 'Status', get: v => (STATUS[v.status] || {}).label }, { key: 'el', label: 'New rental', get: () => 'Blocked — Salik tag missing' }];
    Exporter.pdfTable('Salik tag compliance', cols, no, `salik_compliance_${U.todayISO()}`, `${act.length} active vehicles · ${act.length - no.length} with a tag · ${no.length} missing · ${free} available but blocked from rental`);
  },
  paste() {
    Modal.open({
      title: 'Paste Salik tags', sub: 'One vehicle per line: plate or chassis number, then the tag ID (separated by a tab, comma or space). Copy two columns from Excel and paste.',
      body: `<textarea class="input mono" id="skText" style="min-height:220px" placeholder="Q 87619	1234567890\nU5YPG8141NL061991, 1234567891"></textarea><div id="skPrev" class="small muted mt-sm"></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="skGo" disabled>${icon('check')}Save tags</button>`,
      onOpen: m => {
        let rows = [];
        const parse = () => {
          rows = []; const bad = [];
          $('#skText', m).value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(l => {
            const parts = l.split(/[\t,;]+|\s{2,}/).map(s => s.trim()).filter(Boolean);
            let key, tag;
            if (parts.length >= 2) { tag = parts.pop(); key = parts.join(' '); } else { const sp = l.split(/\s+/); tag = sp.pop(); key = sp.join(' '); }
            const k = key.replace(/\s+/g, '').toUpperCase();
            const v = State.vehicles.find(x => x.chassis_no === k) || State.vehicles.find(x => x.plate.replace(/\s+/g, '').toUpperCase() === k || (x.plate_no && String(x.plate_no) === k && State.vehicles.filter(y => String(y.plate_no) === k).length === 1));
            if (v && tag) rows.push({ chassis_no: v.chassis_no, salik_tag_id: tag, _l: `${v.plate} → ${tag}` }); else bad.push(l);
          });
          $('#skPrev', m).innerHTML = PCRAed.mark(`${U.plural(rows.length, 'vehicle')} matched${bad.length ? ` · <span style="color:var(--rose)">${bad.length} not matched: ${U.esc(bad.slice(0, 4).join(' | '))}${bad.length > 4 ? '…' : ''}</span>` : ''}`);
          $('#skGo', m).disabled = !rows.length;
        };
        $('#skText', m).addEventListener('input', U.debounce(parse, 150));
        $('#skGo', m).addEventListener('click', async () => {
          $('#skGo', m).disabled = true;
          try { const r = await bulkUpdate(rows.map(({ chassis_no, salik_tag_id }) => ({ chassis_no, salik_tag_id })), 'Salik tags'); Modal.close(); Toast.ok(`${r.updated} Salik tags saved`, `${r.unchanged} unchanged${r.errors.length ? ` · ${r.errors.length} errors: ${r.errors[0].error}` : ''}`); }
          catch (e) { Toast.err('Could not save', e.message); $('#skGo', m).disabled = false; }
        });
      }
    });
  }
};

/* ------------------------------ Rates ------------------------------ */
// v128: what a weekly / monthly rate means (the same rule as vc.pack in the database): a value up to twice the
// daily rate is a price per day (× 7 / × 30), a higher one is the whole week / month. Settings "rates" can fix it.
const RATE_N = { week: 7, month: 30 };
const packOf = (kind, val, day, other) => {
  val = +val || 0; day = +day || 0; other = +other || 0; if (!val) return null;
  const n = RATE_N[kind], mode = ((State.settings.rates || {})[kind]) || 'auto', per = U.r2(val * n);
  if (mode === 'total') return val; if (mode === 'day') return per;
  if (day) return val <= 2 * day ? per : val;
  if (!other) return undefined;                                     // nothing to compare with
  if (kind === 'month') return val > other ? val : per;
  return val <= 2 * (other > val ? other / 30 : other) ? per : val;
};
const packNote = (kind, v) => {
  const val = v[kind === 'week' ? 'rate_weekly' : 'rate_monthly'], p = packOf(kind, val, v.rate_daily, v[kind === 'week' ? 'rate_monthly' : 'rate_weekly']);
  if (p === null) return ''; if (p === undefined) return '<span class="vc-pack bad" title="Enter the daily rate too. Until then this rate is not used.">not clear: add the daily rate</span>';
  return `<span class="vc-pack${p !== +val ? ' day' : ''}" title="${p !== +val ? 'Typed per day' : 'Typed for the whole ' + kind} · this amount is charged for ${RATE_N[kind]} days">= AED ${U.money(p)} a ${kind}</span>`;
};
Views.rates = {
  build(el) {
    el.innerHTML = PCRAed.mark(`<div class="section-head"><div><h2>Rental rates</h2><p>Set daily, weekly and monthly rates once per model — or fine-tune single vehicles.</p></div><span class="spacer"></span>
        ${can('vc.settings', 'edit') ? `<button class="btn btn-sm" id="rtMean">${icon('gear')}How weekly and monthly rates are typed</button>` : ''}
        <div class="tpl-tabs" id="rtMode"><button data-mode="models">${icon('layers')}By model</button><button data-mode="vehicles">${icon('car')}Per vehicle</button></div></div>
      <div id="rtModels"></div><div id="rtVehicles"></div>`);
    if ($('#rtMean', el)) $('#rtMean', el).onclick = () => this.meaning(el);
    $('#rtMode', el).addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) { State.ui.rates.mode = b.dataset.mode; this.update(el); } });
    State.tables.rates = new DataTable($('#rtVehicles', el), {
      title: 'Rental rates', exportName: 'rental_rates', rowKey: v => v.id, sort: { key: 'name', dir: 'asc' },
      columns: [FleetCols.plate, FleetCols.vehicle, FleetCols.chassis, FleetCols.status,
        { key: 'rate_daily', label: 'Daily', align: 'right', type: 'num', numeric: true, html: v => inlineInput(v, 'rate_daily', 'number', 96) },
        { key: 'rate_weekly', label: 'Weekly', align: 'right', type: 'num', numeric: true, html: v => inlineInput(v, 'rate_weekly', 'number', 96) + packNote('week', v) },
        { key: 'rate_monthly', label: 'Monthly', align: 'right', type: 'num', numeric: true, html: v => inlineInput(v, 'rate_monthly', 'number', 106) + packNote('month', v) },
        { key: 'deposit_amount', label: 'Deposit', align: 'right', type: 'num', numeric: true, html: v => inlineInput(v, 'deposit_amount', 'number', 96) },
        { key: 'km_limit_daily', label: 'KM / day', hidden: true }, { key: 'km_limit_monthly', label: 'KM / month', hidden: true }, { key: 'extra_km_rate', label: 'Extra KM', hidden: true }, { key: 'insurance_excess', label: 'Ins. excess', align: 'right', type: 'num', numeric: true, html: v => inlineInput(v, 'insurance_excess', 'number', 96) }],
      onRowClick: v => { Drawer.open(v.id); Drawer.tab = 'rates'; Drawer.render(); }
    });
    bindInline($('#rtVehicles', el));
    $('#rtModels', el).addEventListener('click', e => { const b = e.target.closest('[data-apply]'); if (b) this.apply(b.closest('tr')); });
    $('#rtModels', el).addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) this.apply(e.target.closest('tr')); });
  },
  /** how the typed weekly / monthly value is read; the same for reservations and the website */
  meaning(el) {
    const c = Object.assign({ week: 'auto', month: 'auto' }, State.settings.rates || {}), row = (k, n) => `<label class="field"><span>${k === 'week' ? 'Weekly' : 'Monthly'} rate</span><select class="select" id="rm_${k}">${[['auto', `Automatic: up to twice the daily rate = price per day, higher = the whole ${k}`], ['total', `Always the price of the whole ${k} (${n} days)`], ['day', `Always a price per day in a ${k === 'week' ? 'weekly' : 'monthly'} rental (× ${n})`]].map(o => `<option value="${o[0]}" ${c[k] === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>`;
    Modal.open({ title: 'How weekly and monthly rates are typed', sub: 'Reservations and the website use the same amount', size: 'narrow', body: `<div class="grid" style="gap:12px">${row('week', 7)}${row('month', 30)}<p class="muted small">Example: daily 108, weekly 90. 90 is below twice the daily rate, so it is a price per day: 7 days = ${PCRAed.amt('630')}. The typed values are not changed, and reservations already made keep their price.</p></div>`, foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="rmOk">${icon('check')}Save</button>`,
      onOpen: m => { $('#rmOk', m).onclick = async () => { try { State.settings = await API.call('vc_save_settings', { p_key: 'rates', p_value: { week: $('#rm_week', m).value, month: $('#rm_month', m).value } }); Modal.close(); Toast.ok('Saved', 'Used for new reservations and on the website.'); this.update(el); } catch (e) { Toast.err('Not saved', e.message); } }; } });
  },
  groups() {
    const g = new Map();
    V.active().forEach(v => { const k = `${V.name(v)}|${v.model_year || ''}`; if (!g.has(k)) g.set(k, { name: V.name(v), year: v.model_year, list: [] }); g.get(k).list.push(v); });
    return [...g.values()].sort((a, b) => a.name.localeCompare(b.name) || (b.year || 0) - (a.year || 0));
  },
  range(list, k) {
    const vals = list.map(v => v[k]).filter(x => x != null && x !== '').map(Number);
    if (!vals.length) return { txt: '<span class="muted">not set</span>', val: '' };
    const mn = Math.min(...vals), mx = Math.max(...vals);
    const missing = list.length - vals.length;
    return { txt: (mn === mx ? U.money(mn) : `${U.money(mn)} – ${U.money(mx)}`) + (missing ? ` <small class="muted">(${missing} not set)</small>` : ''), val: mn === mx && !missing ? mn : '' };
  },
  update(el) {
    const mode = State.ui.rates.mode;
    $$('#rtMode button', el).forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    $('#rtModels', el).hidden = mode !== 'models'; $('#rtVehicles', el).hidden = mode !== 'vehicles';
    if (mode === 'vehicles') return State.tables.rates.setRows(V.active());
    const groups = this.groups(); const ro = !can('vc.rates', 'edit');
    this._groups = groups; const pk = (l, k) => [...new Set(l.map(v => packNote(k, v)).filter(Boolean))].slice(0, 2).join('');
    $('#rtModels', el).innerHTML = PCRAed.mark(`<div class="card dt"><div class="dt-scroll"><table class="tbl vc-rates"><thead><tr><th>Model</th><th class="right">Vehicles</th><th class="right">Rented</th>
        <th class="right">Daily</th><th class="right">Weekly</th><th class="right">Monthly</th><th class="right" title="AED + VAT, charged after an accident. Empty = standard (AED 1,500)">Ins. excess</th>${ro ? '' : '<th style="width:96px"></th>'}</tr></thead><tbody>
      ${groups.map((g, i) => { const d = this.range(g.list, 'rate_daily'), w = this.range(g.list, 'rate_weekly'), mo = this.range(g.list, 'rate_monthly'), ie = this.range(g.list, 'insurance_excess'); return `<tr data-g="${i}">
        <td><div class="cell-main">${U.esc(g.name)}</div><span class="cell-sub">${g.year || 'year not set'}</span></td><td class="right">${g.list.length}</td><td class="right">${g.list.filter(v => v.status === 'rented').length}</td>
        ${ro ? `<td class="right">${d.txt}</td><td class="right">${w.txt}</td><td class="right">${mo.txt}</td><td class="right">${ie.txt}</td>` : `
        <td class="right"><input class="input input-sm right" type="number" step="0.01" min="0" data-r="rate_daily" value="${d.val}" placeholder="${d.val === '' ? 'daily' : ''}" style="width:96px"><span class="cell-sub">${d.txt}</span></td>
        <td class="right"><input class="input input-sm right" type="number" step="0.01" min="0" data-r="rate_weekly" value="${w.val}" placeholder="${w.val === '' ? 'weekly' : ''}" style="width:96px"><span class="cell-sub">${w.txt}</span>${pk(g.list, 'week')}</td>
        <td class="right"><input class="input input-sm right" type="number" step="0.01" min="0" data-r="rate_monthly" value="${mo.val}" placeholder="${mo.val === '' ? 'monthly' : ''}" style="width:106px"><span class="cell-sub">${mo.txt}</span>${pk(g.list, 'month')}</td>
        <td class="right"><input class="input input-sm right" type="number" step="0.01" min="0" data-r="insurance_excess" value="${ie.val}" placeholder="${ie.val === '' ? '1500' : ''}" style="width:96px"><span class="cell-sub">${ie.txt.includes('not set') ? 'standard 1,500' : ie.txt}</span></td>
        <td><button class="btn btn-xs btn-primary" data-apply>${icon('check')}Apply to ${g.list.length}</button></td>`}</tr>`; }).join('') || `<tr><td colspan="8"><div class="dt-empty">${icon('car')}<b>No active vehicles</b></div></td></tr>`}
      </tbody></table></div></div>`);
  },
  async apply(tr) {
    const g = this._groups[+tr.dataset.g]; if (!g) return;
    const patch = {};
    $$('[data-r]', tr).forEach(i => { if (i.value !== '') patch[i.dataset.r] = U.r2(+i.value); });
    if (!Object.keys(patch).length) return Toast.warn('Enter at least one rate');
    if (!(await Modal.confirm(`Set rates for ${U.plural(g.list.length, 'vehicle')}?`, `${U.esc(g.name)} ${g.year || ''}: ${Object.entries(patch).map(([k, v]) => `${FIELD[k].l} ${U.money(v)}`).join(' · ')}`, 'Apply rates'))) return;
    try { const r = await bulkUpdate(g.list.map(v => Object.assign({ chassis_no: v.chassis_no }, patch)), `Rates for ${g.name}`); Toast.ok(`Rates saved for ${g.name}`, `${r.updated} updated · ${r.unchanged} already had these rates`); }
    catch (e) { Toast.err('Could not save rates', e.message); }
  }
};

/* =====================================================================
   Import & update — RTA "Report Of Vehicles" file + quick-update CSV
   Rules: nothing is ever deleted · the RTA file is compared with the fleet and
   confirmed in reconcile.js (v117) · the CSV adds unknown chassis numbers.
   ===================================================================== */
const Rta = {
  TWO_WORD_MAKES: ['LAND ROVER', 'ALFA ROMEO', 'ASTON MARTIN', 'MERCEDES BENZ', 'ROLLS ROYCE', 'GREAT WALL', 'LYNK & CO'],
  CATEGORIES: ['PRIVATE', 'RENT', 'RENTAL', 'COMMERCIAL', 'EXPORT', 'TAXI', 'PUBLIC', 'MOTORCYCLE', 'TRADE', 'CLASSIC'],
  LABELS: { mortgagedby: 'mortgaged_by', insuranceco: 'insurance_company', insurancecompany: 'insurance_company', expirydate: 'reg_expiry_date', issuedate: 'reg_issue_date',
    finesamount: 'fines_amount', nooffines: 'fines_count', registrationvalidfordays: '_days', makeyear: 'model_year', plateno: '_plate', chassisno: 'chassis_no', model: '_model',
    trafficfile: 'traffic_file', trafficfileno: 'traffic_file', trafficfilenumber: 'traffic_file', trafficcodeno: 'traffic_file', tcno: 'traffic_file', fleetno: 'fleet_no', fleetnumber: 'fleet_no' },
  FIXED: [0, 3, 6, 8, 11, 14, 17, 18, 20, 23, 26],   // layout of the RTA export (fallback)
  t(v) { return v == null ? '' : String(v).replace(/[\r\n\t ]+/g, ' ').replace(/\s{2,}/g, ' ').trim(); },
  isRta(aoa) {
    const top = aoa.slice(0, 12).map(r => r.map(c => Csv.norm(c)).join('|')).join('|');
    return /chassisno/.test(top) && /plateno/.test(top) && (/reportofvehicles/.test(top) || /registrationvalidfordays/.test(top)) && !/salikta/.test(top);
  },
  parse(aoa) {
    const h = aoa.findIndex(r => r.some(c => Csv.norm(c) === 'chassisno'));
    const labels = []; aoa[h].forEach((c, i) => { const n = Csv.norm(c); if (n) labels.push({ i, key: Rta.LABELS[n] || null, label: Rta.t(c) }); });
    const data = aoa.slice(h + 1).filter(r => r.some(c => /^[A-Z0-9]{8,20}$/i.test(Rta.t(c))));
    const occupied = [];
    const width = Math.max(...data.map(r => r.length), 0);
    for (let c = 0; c < width; c++) if (data.some(r => Rta.t(r[c]) !== '')) occupied.push(c);
    let cols;
    if (occupied.length === labels.length) cols = labels.map((l, j) => ({ key: l.key, c: occupied[j] }));
    else if (labels.length === Rta.FIXED.length) cols = labels.map((l, j) => ({ key: l.key, c: Rta.FIXED[j] }));
    else throw new Error('The columns of this RTA file are not in the expected layout. Please send the file to the administrator.');
    const rows = [], bad = [], all = [], inData = new Set(data);
    // v117: a line with a plate but no chassis number is compared too (it is listed as not matched)
    aoa.forEach((r, i) => { if (i <= h || inData.has(r)) return; const o = {}; cols.forEach(({ key, c }) => { if (key) o[key] = Rta.t(r[c]); }); const pl = Rta.plate(o._plate); if (!pl.plate_no || !(o._model || U.isoDate(o.reg_expiry_date))) return;
      all.push(Object.assign({ row: i + 1, reg_expiry_date: U.isoDate(o.reg_expiry_date), reg_issue_date: U.isoDate(o.reg_issue_date), traffic_file: o.traffic_file, fleet_no: o.fleet_no }, pl, Rta.model(o._model))); });
    const line = new Map(aoa.map((r, i) => [r, i + 1]));
    data.forEach((r, n) => {
      const o = {};
      cols.forEach(({ key, c }) => { if (key) o[key] = Rta.t(r[c]); });
      const ch = (o.chassis_no || '').toUpperCase().replace(/\s+/g, '');
      if (!/^[A-Z0-9]{8,20}$/.test(ch)) { bad.push({ row: h + n + 2, error: 'No valid chassis number' }); return; }
      const out = { chassis_no: ch, emirate: 'Dubai' };
      const pl = Rta.plate(o._plate); Object.assign(out, pl);
      const mm = Rta.model(o._model); Object.assign(out, mm);
      if (o.traffic_file) out.traffic_file = o.traffic_file; if (o.fleet_no) out.fleet_no = o.fleet_no;
      const y = parseInt(o.model_year, 10); if (y > 1950 && y < 2100) out.model_year = y;
      out.reg_expiry_date = U.isoDate(o.reg_expiry_date); out.reg_issue_date = U.isoDate(o.reg_issue_date);
      if (o.insurance_company) out.insurance_company = o.insurance_company;
      if (o.mortgaged_by) out.mortgaged_by = o.mortgaged_by;
      const fa = U.num(o.fines_amount), fc = U.num(o.fines_count);
      out.fines_amount = fa == null ? 0 : U.r2(fa); out.fines_count = fc == null ? 0 : Math.round(fc);
      Object.keys(out).forEach(k => { if (out[k] == null || out[k] === '') delete out[k]; });
      out._row = line.get(r) || h + n + 2;
      rows.push(out); const a = Object.assign({}, out, { row: out._row }); delete a._row; all.push(a);
    });
    // duplicates in the file: keep the last one
    const seen = new Map(); rows.forEach(r => seen.set(r.chassis_no, r));
    return { rows: [...seen.values()], all, errors: bad, dupes: rows.length - seen.size };
  },
  plate(s) {
    const tk = Rta.t(s).split(' ').filter(Boolean);
    const out = {};
    const ni = tk.findIndex(x => /^\d+$/.test(x));
    if (ni >= 0) out.plate_no = tk.splice(ni, 1)[0];
    const cat = tk.filter(x => Rta.CATEGORIES.includes(x.toUpperCase()));
    const code = tk.filter(x => !Rta.CATEGORIES.includes(x.toUpperCase()));
    if (cat.length) out.plate_category = cat.map(x => x[0].toUpperCase() + x.slice(1).toLowerCase()).join(' ');
    if (code.length) out.plate_code = code.join('').toUpperCase();
    return out;
  },
  model(s) {
    const m = Rta.t(s).toUpperCase(); if (!m) return {};
    const two = Rta.TWO_WORD_MAKES.find(x => m.startsWith(x + ' '));
    if (two) return { make: two, model: m.slice(two.length + 1) };
    const sp = m.indexOf(' ');
    return sp < 0 ? { make: m } : { make: m.slice(0, sp), model: m.slice(sp + 1) };
  }
};

/* Salik "Vehicle and Tag List" (salik.ae export): PLATE SOURCE · PLATE CODE · PLATE NUMBER ·
   PLATE CATEGORY · CHASSIS NUMBER · SALIK TAG NUMBER, with "Account: 12345678" on top */
const Salik = {
  isSalik(aoa) {
    return aoa.slice(0, 15).some(r => { const n = r.map(c => Csv.norm(c)); return n.some(x => /^saliktag(number|no|id)?$/.test(x)) && n.some(x => /^(chassisnumber|chassisno|platenumber|plateno)$/.test(x)); });
  },
  parse(aoa) {
    const h = aoa.findIndex(r => r.some(c => /^saliktag(number|no|id)?$/.test(Csv.norm(c))));
    const col = {};
    aoa[h].forEach((c, i) => { const n = Csv.norm(c);
      if (/^saliktag/.test(n)) col.tag = i; else if (/^chassis/.test(n)) col.chassis = i; else if (n === 'platenumber' || n === 'plateno') col.no = i;
      else if (n === 'platecode') col.code = i; else if (n === 'platecategory') col.cat = i; else if (n === 'platesource' || n === 'emirate') col.src = i; });
    let account = '';
    aoa.slice(0, h).forEach(r => r.forEach(c => { const m = String(c).match(/account\s*(?:no\.?|number)?\s*:?\s*(\d{4,})/i); if (m) account = m[1]; }));
    const t = v => Rta.t(v);
    const rows = [], errors = [];
    aoa.slice(h + 1).forEach((r, i) => {
      const tag = t(r[col.tag]).replace(/\.0+$/, ''), ch = t(r[col.chassis]).toUpperCase().replace(/\s+/g, '');
      if (!tag && !ch) return;
      if (!tag) { errors.push({ row: h + i + 2, error: `No Salik tag number for ${ch || 'this row'}` }); return; }
      const o = { salik_tag_id: tag.toUpperCase(), _row: h + i + 2 };
      if (ch) o.chassis_no = ch;
      if (col.no != null && t(r[col.no])) o.plate_no = t(r[col.no]).replace(/\.0+$/, '');
      if (col.code != null && t(r[col.code])) o.plate_code = t(r[col.code]).toUpperCase();
      if (col.cat != null && t(r[col.cat])) o.plate_category = t(r[col.cat]);
      if (col.src != null && t(r[col.src])) o.emirate = t(r[col.src]);
      if (account) o.salik_account_no = account;
      rows.push(o);
    });
    return { rows, errors, account };
  }
};

Views.import = {
  plan: null,
  build(el) {
    el.innerHTML = PCRAed.mark(`<div id="imRta"></div>
      <div class="grid g-12">
        <div class="card"><div class="card-head"><div><h3>Upload a file</h3><p>The type is detected automatically</p></div></div>
          <div class="card-body">
            ${canEdit() ? `<label class="dropzone" id="imDz"><input type="file" id="imFile" multiple accept=".xls,.xlsx,.csv,.htm,.html,text/csv,.pdf,application/pdf">
              <div class="dz-ico">${icon('upload')}</div><h3>Drop the file here or click to choose</h3>
              <p>RTA <b>Report Of Vehicles</b> (my-vehicles.xls) · RTA <b>registration cards</b> (PDF) · Salik <b>Vehicle and Tag List</b> · quick-update CSV / Excel</p></label>` : `<div class="notice">${icon('lock')}<span>Your access is view-only. Ask an administrator for edit access to import files.</span></div>`}
            <div id="imPlan" class="mt"></div>
          </div></div>
        <div class="card"><div class="card-head"><div><h3>How updates work</h3><p>Nothing is ever deleted by an upload</p></div></div>
          <div class="card-body vc-howto">
            <div class="mini-item"><span class="kpi-ico t-indigo">${icon('file-check')}</span><div class="grow"><b>RTA “Report Of Vehicles”</b><small>The report is compared with the fleet by <b>chassis number</b> (then fleet no. and traffic file; never by the plate alone). You see registration changes, new vehicles, missing vehicles and conflicts <b>before</b> anything is saved. New cars are added one by one after you confirm them; a missing car keeps its status until you say why it is missing. Rates, rentals, Salik tags and documents are never touched.</small></div></div>
            <div class="mini-item"><span class="kpi-ico t-teal">${icon('pdf')}</span><div class="grow"><b>RTA registration cards (PDF)</b><small>One card per page. Each card is matched by chassis number and saved on its vehicle as its own PDF, exactly as issued — download it any time from Registrations or the vehicle. If the card's expiry is later, the registration is renewed (passing &amp; remarks are cleared). Cars not in the fleet are skipped.</small></div></div>
            <div class="mini-item"><span class="kpi-ico t-sky">${icon('tag')}</span><div class="grow"><b>Salik “Vehicle and Tag List”</b><small>The Excel list from the Salik account. Each tag number is matched to the vehicle by chassis number (or plate) and saved with the Salik account number. Only vehicles already in the system are updated: cars in the list but not in the system are skipped, and cars in the system but not in the list are left untouched.</small></div></div>
            <div class="mini-item"><span class="kpi-ico t-teal">${icon('csv')}</span><div class="grid" style="gap:6px;flex:1"><b>Quick-update CSV</b><small>Download the vehicles (or a blank template), change any cells in Excel, save as CSV and upload. Filled cells update the vehicle with that chassis number; empty cells are ignored; unknown chassis numbers are added.</small>
              <div class="btn-group"><button class="btn btn-xs" id="imAll">${icon('download')}All vehicles (CSV)</button><button class="btn btn-xs" id="imActive">${icon('download')}Active fleet (CSV)</button><button class="btn btn-xs" id="imBlank">${icon('doc')}Blank template</button></div></div></div>
            <div class="mini-item"><span class="kpi-ico t-rose">${icon('car')}</span><div class="grid" style="gap:6px;flex:1"><b>Vehicle colours (fleet register)</b><small>The fleet register Excel (Plate # · Chassis # · Color …). Each row is matched by <b>chassis number</b> and <b>only the colour</b> changes — no other detail, no vehicle added. Empty colours are ignored. Rental agreements without a colour get it too.</small>
              ${canEdit() ? `<div class="btn-group"><label class="btn btn-xs">${icon('upload')}Upload colour list<input type="file" id="imColors" accept=".xls,.xlsx,.csv" hidden></label></div>` : ''}</div></div>
            <div class="mini-item"><span class="kpi-ico t-amber">${icon('history')}</span><div class="grow"><b>Every change is recorded</b><small>Each vehicle’s History tab shows what changed, from which file and by whom.</small></div></div>
          </div></div>
      </div>`);
    $('#imAll', el).addEventListener('click', () => Csv.download(State.vehicles, 'vehicles_all'));
    $('#imActive', el).addEventListener('click', () => Csv.download(V.active(), 'vehicles_active'));
    $('#imBlank', el).addEventListener('click', () => Csv.download([], 'vehicles_template'));
    const ic = $('#imColors', el); if (ic) ic.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) { this.forceColors = true; this.read(f); } });
    const dz = $('#imDz', el); if (!dz) return;
    $('#imFile', el).addEventListener('change', e => { const fs = [...e.target.files]; e.target.value = ''; this.readMany(fs); });
    ['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => this.readMany([...e.dataTransfer.files]));
    if (this.plan) this.show();
    if (global.VCRta) global.VCRta.home();
  },
  // v108: several registration-card PDFs at once are read together (one plan, every page of every file);
  // a spreadsheet is still read one at a time
  async readMany(files) {
    files = (files || []).filter(Boolean); if (!files.length) return;
    if (files.length === 1) return this.read(files[0]);
    const box = $('#imPlan');
    const isPdf = async f => /\.pdf$/i.test(f.name) || new TextDecoder('latin1').decode(new Uint8Array(await f.slice(0, 5).arrayBuffer())) === '%PDF-';
    const pdfs = []; for (const f of files) if (await isPdf(f)) pdfs.push(f);
    if (!pdfs.length) { Toast.warn('One spreadsheet at a time', `Only ${files[0].name} is read.`); return this.read(files[0]); }
    if (pdfs.length < files.length) Toast.warn('Only the PDF cards are read', `${files.length - pdfs.length} other file(s) left out — import a spreadsheet on its own.`);
    try {
      if (!(can('vc.registrations', 'import') || can('vc.import', 'import'))) throw new Error('You do not have permission to import registration cards.');
      const src = []; for (const f of pdfs) src.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      return await this.readCardsMany(src);
    } catch (e) { box.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>The cards could not be read: ${U.esc(e.message)}</span></div>`); this.plan = null; }
  },
  async read(file) {
    const box = $('#imPlan');
    box.innerHTML = `<div class="skeleton" style="height:90px"></div>`;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      if (/\.pdf$/i.test(file.name) || new TextDecoder('latin1').decode(buf.slice(0, 5)) === '%PDF-') {
        if (!(can('vc.registrations', 'import') || can('vc.import', 'import'))) throw new Error('You do not have permission to import registration cards.');
        return await this.readCards(file, buf);
      }
      await Libs.load('xlsx');
      const head = new TextDecoder('latin1').decode(buf.slice(0, 400)).trim().toLowerCase();
      const isText = /\.csv$/i.test(file.name) || head.startsWith('<');
      const wb = XLSX.read(buf, isText ? { type: 'array', raw: true, codepage: 65001 } : { type: 'array', cellDates: true });
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      if (this.forceColors || Colors.isRegister(aoa)) {
        this.forceColors = false;
        return await this.readColors(file.name, aoa);
      } else if (Rta.isRta(aoa)) {
        this.plan = null;
        return await global.VCRta.read(Rta.parse(aoa), file.name);   // v117: reconcile.js
      } else if (Salik.isSalik(aoa)) {
        this.plan = this.planSalik(Salik.parse(aoa), file.name);
      } else {
        const p = Csv.parse(aoa);
        this.plan = this.planCsv(p, file.name);
      }
      this.show();
    } catch (e) { box.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span><b>${U.esc(file.name)}</b> could not be read: ${U.esc(e.message)}</span></div>`); this.plan = null; }
  },
  /* ---------- (v78) vehicle colours: only the colour, matched by chassis number ---------- */
  async readColors(file, aoa) {
    const box = $('#imPlan');
    const rows = Colors.parse(aoa);
    if (!rows.length) throw new Error('No rows with a “Chassis” and a “Color” column were found.');
    box.innerHTML = PCRAed.mark(`<div class="notice">${icon('refresh')}<span>Checking <b>${U.esc(file)}</b> against the fleet…</span></div>`);
    const res = [];
    for (let i = 0; i < rows.length; i += 200) res.push(...((await API.call('vc_colors_import', { p_rows: rows.slice(i, i + 200), p_apply: false, p_file: file })).rows || []));
    const L = { change: [], same: [], notfleet: [], blank: [] }; res.forEach(r => (L[r.state] || L.notfleet).push(r));
    this.plan = { mode: 'colors', file, rows, res, lists: L, tab: L.change.length ? 'change' : 'same', errors: [] };
    this.showColors();
  },
  showColors() {
    const p = this.plan, box = $('#imPlan'), L = p.lists;
    const tabs = [['change', 'Colour will change', L.change.length, 'teal'], ['same', 'Same colour', L.same.length, 'slate'], ['notfleet', 'Not in the fleet (skipped)', L.notfleet.length, 'violet'], ['blank', 'No colour in the file (skipped)', L.blank.length, 'orange']];
    const list = L[p.tab] || [];
    const differs = L.change.concat(L.same).filter(r => r.plate_differs).length;
    box.innerHTML = PCRAed.mark(`<div class="vc-plan">
      <div class="vc-plan-head">${icon('car')}<div class="grow"><b>${U.esc(p.file)}</b><small>Vehicle colours · ${U.plural(p.rows.length, 'row')} · matched by chassis number · only the colour is changed${differs ? ` · <span style="color:var(--amber)">${differs} with a different plate in the file (colour still by chassis)</span>` : ''}</small></div><button class="icon-btn ghost" id="imClear" title="Close">${icon('x')}</button></div>
      <div class="filter-chips mt-sm" id="imTabs">${tabs.map(([k, l, n, t]) => `<button class="fchip ${p.tab === k ? 'active' : ''}" data-tab="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(n)}</i></button>`).join('')}</div>
      <div class="vc-plan-list"><table class="tbl"><thead><tr><th>Plate</th><th>Chassis No</th><th>Now</th><th>From the file</th></tr></thead><tbody>
        ${list.slice(0, 500).map(r => `<tr><td>${U.esc(r.vehicle_plate || r.plate || '—')}${r.plate_differs ? `<span class="cell-sub" style="color:var(--amber)">file: ${U.esc(r.plate)}</span>` : ''}</td><td class="mono small">${U.esc(r.chassis)}</td><td>${U.esc(r.old || '—')}</td><td><b>${U.esc(r.color || '—')}</b></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nothing here.</td></tr>'}
      </tbody></table></div>
      <div class="vc-plan-foot"><span class="muted small"><b>${L.change.length}</b> colour${L.change.length === 1 ? '' : 's'} to update · nothing else changes · no vehicle added or deleted</span><span class="spacer"></span>
        <button class="btn btn-primary" id="imGo" ${L.change.length ? '' : 'disabled'}>${icon('check')}Update ${U.int(L.change.length)} colour${L.change.length === 1 ? '' : 's'}</button></div></div>`);
    $('#imClear').addEventListener('click', () => { this.plan = null; box.innerHTML = ''; });
    $('#imTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { p.tab = b.dataset.tab; this.showColors(); } });
    $('#imGo').addEventListener('click', () => this.applyColors());
  },
  async applyColors() {
    const p = this.plan, btn = $('#imGo');
    if (!(await Modal.confirm('Update the colours?', `${p.lists.change.length} vehicle colour${p.lists.change.length === 1 ? '' : 's'} will be updated (matched by chassis number). No other detail changes. Each change is in the vehicle's history.`, 'Update colours'))) return;
    btn.disabled = true;
    const rows = p.lists.change.map(r => ({ chassis: r.chassis, plate: r.plate, color: r.color }));
    const tot = { updated: 0, agreements: 0 };
    try {
      for (let i = 0; i < rows.length; i += 100) {
        btn.innerHTML = PCRAed.mark(`${icon('refresh')}Saving ${Math.min(i + 100, rows.length)} / ${rows.length}…`);
        const r = await API.call('vc_colors_import', { p_rows: rows.slice(i, i + 100), p_apply: true, p_file: p.file });
        tot.updated += r.updated; tot.agreements += r.agreements;
      }
      await App.load(false);
      this.plan = null;
      const box = $('#imPlan');
      if (box) box.innerHTML = PCRAed.mark(`<div class="notice green">${icon('check')}<span><b>${U.esc(p.file)} applied.</b> ${tot.updated} vehicle colour${tot.updated === 1 ? '' : 's'} updated${tot.agreements ? ` · colour filled in on ${tot.agreements} rental agreement${tot.agreements === 1 ? '' : 's'}` : ''}. Nothing else changed.</span></div>`);
      Toast.ok('Colours updated', `${tot.updated} vehicles`);
    } catch (e) { Toast.err('Stopped', e.message); btn.disabled = false; btn.innerHTML = PCRAed.mark(`${icon('check')}Try again`); }
  },
  /* ---------- registration cards PDF ---------- */
  async readCards(file, buf) { return this.readCardsMany([{ name: file.name, bytes: buf }]); },
  async readCardsMany(src) {
    const box = $('#imPlan');
    await Libs.load('pdflib');
    const pages = [];
    for (let i = 0; i < src.length; i++) {
      box.innerHTML = PCRAed.mark(`<div class="notice">${icon('refresh')}<span>Reading <b>${U.esc(src[i].name)}</b>${src.length > 1 ? ` (${i + 1} of ${src.length})` : ''}…</span></div>`);
      try { (await Cards.readPdf(src[i].bytes)).forEach(pg => { pg.src = i; pg.fileName = src[i].name; pages.push(pg); }); }
      catch (e) { pages.push({ src: i, fileName: src[i].name, page_no: 1, ok: false, error: `The file could not be opened: ${e.message}`, fields: {} }); }
    }
    const byCh = new Map(State.vehicles.map(v => [v.chassis_no, v]));
    const file = src.length === 1 ? src[0].name : `${src.length} files`;
    const plan = { mode: 'cards', file, sources: src, bytes: src[0].bytes, pages, regExpiry: true, insurance: true, lists: { renew: [], add: [], older: [], already: [], notfleet: [], unread: [] } };
    const seen = new Set();
    for (const p of pages) {
      if (!p.ok) { plan.lists.unread.push({ p }); continue; }
      if (seen.has(p.fingerprint)) { p.dupe = true; plan.lists.already.push({ p, v: null }); continue; }   // the same card twice in this upload
      seen.add(p.fingerprint);
      const f = p.fields;
      let v = f.chassis_no ? byCh.get(f.chassis_no) : null;
      if (!v && f.plate_no) v = State.vehicles.find(x => String(x.plate_no) === String(f.plate_no) && (!f.plate_code || (x.plate_code || '') === f.plate_code) && (!f.chassis_no || x.chassis_no === f.chassis_no));
      if (!v) { plan.lists.notfleet.push({ p }); continue; }
      p.v = v;
      if (Cards.list(v.id).some(c => c.fingerprint === p.fingerprint)) { plan.lists.already.push({ p, v }); continue; }
      const later = f.expiry_date && (!v.reg_expiry_date || f.expiry_date > U.isoDate(v.reg_expiry_date));
      // v106: a card that expires BEFORE the vehicle's current registration expiry is an old card: not uploaded
      if (f.expiry_date && v.reg_expiry_date && f.expiry_date < U.isoDate(v.reg_expiry_date)) { plan.lists.older.push({ p, v }); continue; }
      (later ? plan.lists.renew : plan.lists.add).push({ p, v });
    }
    plan.tab = plan.lists.renew.length ? 'renew' : plan.lists.add.length ? 'add' : plan.lists.older.length ? 'older' : plan.lists.notfleet.length ? 'notfleet' : 'already';
    this.plan = plan;
    if (plan.lists.older.length && !plan.lists.renew.length && !plan.lists.add.length) {
      const o = plan.lists.older[0];
      Toast.warn(plan.lists.older.length === 1 ? 'This is an expired card — upload the newer card' : `${plan.lists.older.length} cards are older than the current registration`,
        plan.lists.older.length === 1 ? `The card expires ${U.fmtDate(o.p.fields.expiry_date)}, the registration of ${V.title(o.v)} already runs to ${U.fmtDate(o.v.reg_expiry_date)}. Nothing was uploaded.` : 'They were not uploaded. Upload the newer cards.');
    }
    this.show();
  },
  showCards() {
    const p = this.plan, L = p.lists, box = $('#imPlan');
    const tabs = [['renew', 'Renews the registration', L.renew.length, 'teal'], ['add', 'Card added', L.add.length, 'green'], ['older', 'Older card (not uploaded)', L.older.length, 'amber'], ['already', 'Already stored', L.already.length, 'slate'],
      ['notfleet', 'Not in the fleet (skipped)', L.notfleet.length, 'violet'], ['unread', 'Could not be read', L.unread.length, 'rose']];
    const n = L.renew.length + L.add.length;
    const pl = f => `<span class="plate"><i>${U.esc(f.plate_code || '')}</i>${U.esc(f.plate_no || f.traffic_plate || '—')}</span>`;
    const rows = (L[p.tab] || []).slice(0, 400).map(({ p: pg, v }) => {
      const f = pg.fields || {};
      return `<tr ${v ? `class="click" data-open-vehicle="${v.id}"` : ''}><td class="muted">${p.sources && p.sources.length > 1 ? `<span class="cell-sub">${U.esc(pg.fileName || '')}</span>` : ''}${pg.page_no}${pg.dupe ? '<span class="cell-sub">twice in this upload</span>' : ''}</td><td>${pl(f)}</td><td>${v ? U.esc(V.title(v)) : U.esc(f.vehicle_type || '—')}</td><td class="mono small">${U.esc(f.chassis_no || '—')}</td>
        <td>${v && p.tab === 'renew' ? `<span class="chg-old">${U.fmtDate(v.reg_expiry_date) || '—'}</span> → ` : ''}<span class="${p.tab === 'renew' ? 'chg-new' : ''}">${U.fmtDate(f.expiry_date) || '—'}</span>${v && p.tab === 'older' ? `<span class="cell-sub" style="color:var(--rose)">Expired card — registration already runs to ${U.fmtDate(v.reg_expiry_date)}. Upload the newer card.</span>` : ''}</td>
        <td>${U.fmtDate(f.insurance_expiry) || '—'}${f.policy_no ? `<span class="cell-sub mono">${U.esc(f.policy_no)}</span>` : ''}</td>
        <td class="small">${U.esc([f.color, f.model_year, f.vehicle_class].filter(Boolean).join(' · '))}${pg.error ? `<span class="cell-sub" style="color:var(--rose)">${U.esc(pg.error)}</span>` : ''}</td></tr>`;
    });
    box.innerHTML = PCRAed.mark(`<div class="vc-plan">
      <div class="vc-plan-head">${icon('file-check')}<div class="grow"><b>${U.esc(p.file)}</b><small>RTA registration cards · ${p.sources && p.sources.length > 1 ? `${p.sources.length} PDF files · ` : ''}${U.plural(p.pages.length, 'page')} (one card per page)</small></div><button class="icon-btn ghost" id="imClear" title="Close">${icon('x')}</button></div>
      <label class="check mt-sm"><input type="checkbox" id="imRegExp" ${p.regExpiry ? 'checked' : ''}><span></span>Renew the registration expiry from the card when the card's date is later</label>
      <label class="check"><input type="checkbox" id="imIns" ${p.insurance ? 'checked' : ''}><span></span>Update insurance expiry &amp; policy number from the card when the card's date is later</label>
      <div class="filter-chips mt-sm" id="imTabs">${tabs.map(([k, l, c, t]) => `<button class="fchip ${p.tab === k ? 'active' : ''}" data-tab="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(c)}</i></button>`).join('')}</div>
      <div class="vc-plan-list">${p.tab === 'notfleet' ? '<p class="small muted" style="margin-bottom:8px">No vehicle with this chassis number is in the fleet. Import the RTA <b>Report Of Vehicles</b> first, then upload the cards again.</p>' : ''}
        <table class="tbl"><thead><tr><th>Page</th><th>Plate</th><th>Vehicle</th><th>Chassis No</th><th>Registration expiry</th><th>Insurance</th><th>Card details</th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="7" class="muted">Nothing here</td></tr>'}</tbody></table></div>
      <div class="vc-plan-foot"><span class="muted small">Each card is saved on its vehicle as its own PDF page, exactly as issued, compressed to about 3 KB (the card background and font are stored once for all cards). ${p.regExpiry && L.renew.length ? `<b>${L.renew.length}</b> registration${L.renew.length === 1 ? '' : 's'} renewed (passing &amp; remarks cleared).` : ''}</span><span class="spacer"></span>
        <button class="btn btn-primary" id="imGo" ${n ? '' : 'disabled'}>${icon('check')}Save ${U.int(n)} card${n === 1 ? '' : 's'}</button></div>
    </div>`);
    $('#imClear').addEventListener('click', () => { this.plan = null; box.innerHTML = ''; });
    $('#imTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { p.tab = b.dataset.tab; this.show(); } });
    $('#imRegExp').addEventListener('change', e => { p.regExpiry = e.target.checked; this.show(); });
    $('#imIns').addEventListener('change', e => { p.insurance = e.target.checked; });
    $('#imGo').addEventListener('click', () => this.applyCards());
  },
  async applyCards() {
    const p = this.plan, todo = p.lists.renew.concat(p.lists.add);
    if (!todo.length) return;
    if (!(await Modal.confirm('Save these registration cards?', `${todo.length} card${todo.length === 1 ? '' : 's'} will be saved on ${todo.length === 1 ? 'its vehicle' : 'their vehicles'}.${p.regExpiry && p.lists.renew.length ? ` ${p.lists.renew.length} registration expiry date${p.lists.renew.length === 1 ? '' : 's'} will be renewed from the cards — their passing and remarks are cleared and kept in the history.` : ''} Nothing is deleted.`, 'Save cards'))) return;
    const btn = $('#imGo'); btn.disabled = true;
    const tot = { added: 0, already: 0, renewed: 0, insurance: 0, skipped: 0, errors: [], stored: 0, original: 0, shared: 0 };
    try {
      await Libs.load('pdflib');
      const docs = new Map(), sources = p.sources || [{ name: p.file, bytes: p.bytes }];
      const docOf = async i => { if (!docs.has(i)) docs.set(i, await global.PDFLib.PDFDocument.load(sources[i].bytes, { updateMetadata: false })); return docs.get(i); };
      const sentAssets = new Set();
      let batch = [], batchFile = null;
      const flush = async () => {
        if (!batch.length) return;
        const r = await API.call('vc_save_reg_cards', { p_cards: batch, p_file: batchFile || p.file, p_opts: { reg_expiry: !!p.regExpiry, insurance: !!p.insurance } });
        ['added', 'already', 'renewed', 'insurance', 'skipped'].forEach(k => { tot[k] += r[k] || 0; }); tot.errors = tot.errors.concat(r.errors || []);
        batch = [];
      };
      for (let i = 0; i < todo.length; i++) {
        const { p: pg, v } = todo[i];
        btn.innerHTML = PCRAed.mark(`${icon('refresh')}Saving ${i + 1} / ${todo.length}…`);
        const fileName = sources[pg.src || 0].name;
        if (batchFile !== null && batchFile !== fileName) await flush();
        batchFile = fileName;
        const part = await Cards.splitPage(await docOf(pg.src || 0), pg.page_no - 1);
        tot.stored += part.pdf.length; tot.original += part.plainSize + part.assets.reduce((n, a) => n + a.data.length, 0);
        const need = part.assets.filter(a => !sentAssets.has(a.sha));
        if (need.length) {
          const missing = await API.call('vc_card_assets_missing', { p_shas: need.map(a => a.sha) });
          for (const a of need) {
            if ((missing || []).includes(a.sha)) { await API.call('vc_save_card_asset', { p_sha: a.sha, p_data: Cards.bytesToB64(a.data) }); tot.shared += a.data.length; }
            sentAssets.add(a.sha);
          }
        }
        batch.push({ vehicle_id: v.id, fingerprint: pg.fingerprint, page_no: pg.page_no, pdf: Cards.bytesToB64(part.pdf), assets: part.assets.map(a => a.sha), fields: pg.fields });
        if (batch.length >= 8) await flush();
      }
      await flush();
      Files.sweep({ force: true, rounds: 3 });   // the new cards go to Storage
      await App.load(false);
      this.plan = null;
      const box = $('#imPlan');
      if (box) box.innerHTML = PCRAed.mark(`<div class="notice green">${icon('check')}<span><b>${U.esc(p.file)} saved.</b> ${tot.added} card${tot.added === 1 ? '' : 's'} added${tot.already ? ` · ${tot.already} already stored` : ''} · ${tot.renewed} registration${tot.renewed === 1 ? '' : 's'} renewed${tot.insurance ? ` · ${tot.insurance} insurance updated` : ''} · storage used ${Cards.kb(tot.stored + tot.shared)} instead of ${Cards.kb(tot.original)}${tot.skipped ? ` · <b style="color:var(--rose)">${tot.skipped} skipped</b>: ${U.esc(tot.errors.slice(0, 3).map(e => 'page ' + e.page + ' — ' + e.error).join(' | '))}` : ''}</span></div>`);
      Toast.ok('Registration cards saved', `${tot.added} added · ${tot.renewed} renewed`);
    } catch (e) {
      Toast.err('Saving stopped', /vc_save_reg_cards|vc_card_assets_missing|schema cache/i.test(e.message) ? 'Run migrations/SQL_011.sql in Supabase first.' : e.message);
      btn.disabled = false; btn.innerHTML = PCRAed.mark(`${icon('check')}Try again`);
    }
  },
  planSalik(p, file) {
    const byCh = new Map(State.vehicles.map(v => [v.chassis_no, v]));
    const byTag = new Map(State.vehicles.filter(v => v.salik_tag_id).map(v => [v.salik_tag_id, v]));
    const plan = { mode: 'salik', file, account: p.account, rows: p.rows, errors: p.errors.slice(), lists: { set: [], changed: [], account: [], same: [], notfleet: [], moved: [], conflict: [], notinfile: [] } };
    const inFile = new Set();
    // which fleet vehicles appear in the file (so a tag is only moved between cars that are both in the list)
    p.rows.forEach(r => { const v = (r.chassis_no && byCh.get(r.chassis_no)) || (r.plate_no && State.vehicles.find(x => String(x.plate_no) === String(r.plate_no) && (!r.plate_code || x.plate_code === r.plate_code))); if (v) inFile.add(v.id); });
    p.rows.forEach(r => {
      let v = r.chassis_no ? byCh.get(r.chassis_no) : null;
      if (!v && r.plate_no) v = State.vehicles.find(x => String(x.plate_no) === String(r.plate_no) && (!r.plate_code || x.plate_code === r.plate_code));
      if (!v) return plan.lists.notfleet.push({ r });
      const owner = byTag.get(r.salik_tag_id);
      if (owner && owner.id !== v.id) {
        if (!inFile.has(owner.id)) return plan.lists.conflict.push({ r, v, from: owner });
        plan.lists.moved.push({ r, v, from: owner });
      }
      if (!v.salik_tag_id) plan.lists.set.push({ r, v });
      else if (v.salik_tag_id !== r.salik_tag_id) plan.lists.changed.push({ r, v });
      else if (r.salik_account_no && v.salik_account_no !== r.salik_account_no) plan.lists.account.push({ r, v });
      else plan.lists.same.push({ r, v });
    });
    plan.lists.notinfile = State.vehicles.filter(v => !inFile.has(v.id)).map(v => ({ v }));
    plan.tab = plan.lists.set.length ? 'set' : plan.lists.changed.length ? 'changed' : 'same';
    return plan;
  },
  planCsv(p, file) {
    const byCh = new Map(State.vehicles.map(v => [v.chassis_no, v]));
    const plan = { mode: 'csv', file, rows: [], errors: p.errors.slice(), unknown: p.unknown, lists: { new: [], changed: [], same: [] } };
    p.rows.forEach(r => {
      let v = r.chassis_no ? byCh.get(r.chassis_no) : null;
      if (!v && !r.chassis_no) {
        v = (r.fleet_no && State.vehicles.find(x => x.fleet_no === r.fleet_no)) || (r.plate_no && State.vehicles.find(x => String(x.plate_no) === String(r.plate_no) && (!r.plate_code || x.plate_code === String(r.plate_code).toUpperCase())));
        if (!v) { plan.errors.push({ row: r._row, error: 'No chassis number and no vehicle with this fleet no / plate' }); return; }
        r.chassis_no = v.chassis_no;
      }
      if (!v) { plan.lists.new.push({ r }); plan.rows.push(r); return; }
      const diff = Object.keys(r).filter(k => k !== '_row' && k !== 'chassis_no' && FIELD[k]).filter(k => {
        const f = FIELD[k], a = v[k], b = r[k];
        if (f.t === 'date') return (U.isoDate(a) || null) !== b;
        if (f.t === 'num' || f.t === 'int') return a == null || +a !== +b;
        return String(a == null ? '' : a) !== String(b);
      });
      if (diff.length) { plan.lists.changed.push({ r, v, diff }); plan.rows.push(r); } else plan.lists.same.push({ r, v });
    });
    plan.tab = plan.lists.changed.length ? 'changed' : 'new';
    return plan;
  },
  show() {
    const p = this.plan, box = $('#imPlan'); if (!p || !box) return;
    if (p.mode === 'cards') return this.showCards();
    if (p.mode === 'colors') return this.showColors();
    const L = p.lists;
    const tabs = p.mode === 'salik'
      ? [['set', 'Tag added', L.set.length, 'green'], ['changed', 'Tag replaced', L.changed.length, 'teal'], ['account', 'Account No updated', L.account.length, 'sky'], ['same', 'Unchanged', L.same.length, 'slate'],
         ['moved', 'Moved from another car', L.moved.length, 'amber'], ['conflict', 'Tag used by another car (skipped)', L.conflict.length, 'rose'], ['notfleet', 'Not in the fleet (skipped)', L.notfleet.length, 'violet'], ['notinfile', 'In fleet, not in list (skipped)', L.notinfile.length, 'orange']]
      : [['changed', 'Will be updated', L.changed.length, 'teal'], ['new', 'New vehicles', L.new.length, 'green'], ['same', 'Unchanged', L.same.length, 'slate']];
    if (p.errors.length) tabs.push(['errors', 'Rows with problems', p.errors.length, 'rose']);
    const send = this.toSend();
    box.innerHTML = PCRAed.mark(`<div class="vc-plan">
      <div class="vc-plan-head">${icon('csv')}<div class="grow"><b>${U.esc(p.file)}</b><small>${p.mode === 'salik' ? `Salik vehicle &amp; tag list${p.account ? ' · account ' + U.esc(p.account) : ''}` : 'Quick-update file'} · ${U.plural(p.mode === 'salik' ? p.rows.length : L.new.length + L.changed.length + L.same.length, 'vehicle')} in the file${p.dupes ? ` · ${p.dupes} duplicate rows ignored` : ''}${p.unknown && p.unknown.length ? ` · ignored columns: ${U.esc(p.unknown.join(', '))}` : ''}</small></div><button class="icon-btn ghost" id="imClear" title="Close">${icon('x')}</button></div>

      <div class="filter-chips mt-sm" id="imTabs">${tabs.map(([k, l, n, t]) => `<button class="fchip ${p.tab === k ? 'active' : ''}" data-tab="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(n)}</i></button>`).join('')}</div>
      <div class="vc-plan-list">${this.list(p)}</div>
      <div class="vc-plan-foot"><span class="muted small">${send.add ? `<b>${send.add}</b> to add` : 'Nothing to add'} · ${send.upd ? `<b>${send.upd}</b> to update` : 'nothing to update'} · no vehicle is deleted</span><span class="spacer"></span>
        <button class="btn btn-primary" id="imGo" ${send.rows.length ? '' : 'disabled'}>${icon('check')}Apply ${U.int(send.rows.length)} change${send.rows.length === 1 ? '' : 's'}</button></div>
    </div>`);
    $('#imClear').addEventListener('click', () => { this.plan = null; box.innerHTML = ''; });
    $('#imTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { p.tab = b.dataset.tab; this.show(); } });

    $('#imGo').addEventListener('click', () => this.apply());
  },
  toSend() {
    const p = this.plan, L = p.lists;
    if (p.mode === 'salik') {
      const strip = r => { const o = { chassis_no: r.chassis_no, salik_tag_id: r.salik_tag_id }; if (r.salik_account_no) o.salik_account_no = r.salik_account_no; return o; };
      const blocked = new Set(L.conflict.map(x => x.v.id));
      const upd = L.set.concat(L.changed, L.account).filter(({ v }) => !blocked.has(v.id)).map(({ r, v }) => strip(Object.assign({}, r, { chassis_no: v.chassis_no })));
      return { rows: upd, add: 0, upd: upd.length };
    }
    if (p.mode === 'csv') return { rows: p.rows.map(r => { const o = Object.assign({}, r); delete o._row; return o; }), add: L.new.length, upd: L.changed.length };
    return { rows: [], add: 0, upd: 0 };
  },
  list(p) {
    const L = p.lists, k = p.tab, max = 300;
    const tbl = (head, rows) => `<table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, max).join('') || `<tr><td colspan="${head.length}" class="muted">Nothing here</td></tr>`}</tbody></table>${rows.length > max ? `<p class="small muted mt-sm">…and ${rows.length - max} more</p>` : ''}`;
    const pl = r => `<span class="plate"><i>${U.esc(r.plate_code || '')}</i>${U.esc(r.plate_no || '—')}</span>`;
    const nm = r => U.esc([r.make, r.model].filter(Boolean).join(' ') + (r.model_year ? ' ' + r.model_year : ''));
    if (k === 'errors') return tbl(['Row', 'Problem'], p.errors.map(e => `<tr><td>${e.row || ''}</td><td>${U.esc(e.error)}</td></tr>`));
    if (k === 'new') return tbl(['Plate', 'Vehicle', 'Chassis No', 'Registration expiry', 'Fines'], L.new.map(({ r }) => `<tr><td>${pl(r)}</td><td>${nm(r)}</td><td class="mono small">${U.esc(r.chassis_no)}</td><td>${U.fmtDate(r.reg_expiry_date) || '—'}</td><td class="right">${r.fines_amount ? 'AED ' + U.money(r.fines_amount) : '—'}</td></tr>`));
    if (k === 'same') return tbl(['Plate', 'Vehicle', 'Chassis No'], L.same.map(({ v }) => `<tr><td>${pl(v)}</td><td>${U.esc(V.title(v))}</td><td class="mono small">${U.esc(v.chassis_no)}</td></tr>`));
    if (p.mode === 'salik') {
      const tag = x => `<span class="mono small">${U.esc(x || '—')}</span>`;
      if (k === 'set' || k === 'account' || k === 'same') return tbl(['Plate', 'Vehicle', 'Salik tag', 'Account'], L[k].map(({ r, v }) => `<tr><td>${pl(v)}</td><td>${U.esc(V.title(v))}</td><td>${k === 'set' ? `<span class="chg-new">${tag(r.salik_tag_id)}</span>` : tag(r.salik_tag_id)}</td><td>${k === 'account' ? `<span class="chg-old">${U.esc(v.salik_account_no || '—')}</span> → <span class="chg-new">${U.esc(r.salik_account_no)}</span>` : U.esc(r.salik_account_no || v.salik_account_no || '—')}</td></tr>`));
      if (k === 'changed') return tbl(['Plate', 'Vehicle', 'Tag now', 'Tag in file'], L.changed.map(({ r, v }) => `<tr><td>${pl(v)}</td><td>${U.esc(V.title(v))}</td><td><span class="chg-old">${tag(v.salik_tag_id)}</span></td><td><span class="chg-new">${tag(r.salik_tag_id)}</span></td></tr>`));
      if (k === 'moved') return `<p class="small muted" style="margin-bottom:8px">These tags are on another vehicle in the fleet today. Applying the file moves them to the car shown in the Salik list.</p>` + tbl(['Tag', 'Now on', 'Moves to'], L.moved.map(({ r, v, from }) => `<tr><td>${tag(r.salik_tag_id)}</td><td>${pl(from)} <span class="muted">${U.esc(V.name(from))}</span></td><td>${pl(v)} <span class="muted">${U.esc(V.name(v))}</span></td></tr>`));
      if (k === 'conflict') return `<p class="small muted" style="margin-bottom:8px">The tag in the file is saved on a different car that is <b>not</b> in this Salik list. Skipped so that car is not changed — check it and fix the tag by hand if needed.</p>` + tbl(['Tag', 'Car in the file', 'Tag is now on'], L.conflict.map(({ r, v, from }) => `<tr><td>${tag(r.salik_tag_id)}</td><td>${pl(v)} <span class="muted">${U.esc(V.name(v))}</span></td><td class="click" data-open-vehicle="${from.id}">${pl(from)} <span class="muted">${U.esc(V.name(from))}</span></td></tr>`));
      if (k === 'notfleet') return `<p class="small muted" style="margin-bottom:8px">These vehicles are in the Salik list but not in the system. They are <b>skipped</b> — nothing is added.</p>` + tbl(['Plate', 'Chassis No', 'Salik tag'], L.notfleet.map(({ r }) => `<tr><td>${pl(r)}</td><td class="mono small">${U.esc(r.chassis_no || '—')}</td><td>${tag(r.salik_tag_id)}</td></tr>`));
      if (k === 'notinfile') return `<p class="small muted" style="margin-bottom:8px">Vehicles in the system that are not in this Salik list. They are <b>skipped</b> — nothing changes on them.</p>` + tbl(['Plate', 'Vehicle', 'Tag in fleet'], L.notinfile.map(({ v }) => `<tr class="click" data-open-vehicle="${v.id}"><td>${pl(v)}</td><td>${U.esc(V.title(v))}</td><td>${tag(v.salik_tag_id)}</td></tr>`));
    }
    if (k === 'changed') return tbl(['Plate', 'Vehicle', 'Changes'], L.changed.map(({ r, v, diff }) => `<tr><td>${pl(v)}</td><td>${U.esc(V.title(v))}</td><td class="small">${diff.map(d => `<div><span class="muted">${U.esc(FIELD[d].l)}:</span> <span class="chg-old">${U.esc(Hist.fmt(d, v[d]))}</span> → <span class="chg-new">${U.esc(Hist.fmt(d, r[d]))}</span></div>`).join('')}</td></tr>`));
    return '';
  },
  async apply() {
    const p = this.plan, s = this.toSend();
    if (!s.rows.length) return;
    if (!(await Modal.confirm('Apply this file?', `${s.add} new vehicle${s.add === 1 ? '' : 's'} will be added and ${s.upd} updated${p.mode === 'salik' ? ' (Salik tag and account only)' : ''}. No vehicle is deleted.`, 'Apply'))) return;
    const btn = $('#imGo'); btn.disabled = true;
    if (p.mode === 'salik' && p.lists.moved.length) {
      // a tag can belong to one car only: take it off the old car first
      const send = new Set(s.rows.map(r => r.salik_tag_id));
      for (const { r, from } of p.lists.moved) {
        if (!send.has(r.salik_tag_id)) continue;
        try { await API.call('vc_save_vehicle', { p_id: from.id, p_data: { salik_tag_id: null, salik_notes: `Tag ${r.salik_tag_id} moved to another vehicle (Salik list ${p.file})` } }); }
        catch (e) { Toast.err('Could not move tag ' + r.salik_tag_id, e.message); }
      }
    }
    const tot = { added: 0, updated: 0, unchanged: 0, skipped: 0, errors: [] };
    try {
      for (let i = 0; i < s.rows.length; i += 150) {
        btn.innerHTML = PCRAed.mark(`${icon('refresh')}Saving ${Math.min(i + 150, s.rows.length)} / ${s.rows.length}…`);
        const r = await API.call('vc_import', { p_rows: s.rows.slice(i, i + 150), p_mode: p.mode === 'salik' ? 'csv' : p.mode, p_file: p.file, p_opts: { fines: !!p.fines, label: p.mode === 'salik' ? 'Salik list' : 'CSV update' } });
        ['added', 'updated', 'unchanged', 'skipped'].forEach(k => { tot[k] += r[k]; }); tot.errors = tot.errors.concat(r.errors || []);
      }
      await App.load(false);
      this.plan = null;
      const box = $('#imPlan');
      if (box) box.innerHTML = PCRAed.mark(`<div class="notice green">${icon('check')}<span><b>${U.esc(p.file)} applied.</b> ${tot.added} added · ${tot.updated} updated · ${tot.unchanged} unchanged${tot.skipped ? ` · <b style="color:var(--rose)">${tot.skipped} skipped</b>: ${U.esc(tot.errors.slice(0, 3).map(e => (e.chassis ? e.chassis + ' — ' : '') + e.error).join(' | '))}` : ''}</span></div>`);
      Toast.ok('Import complete', `${tot.added} added · ${tot.updated} updated`);
    } catch (e) { Toast.err('Import stopped', e.message); btn.disabled = false; btn.innerHTML = PCRAed.mark(`${icon('check')}Try again`); }
  }
};

/* =====================================================================
   (v78) Vehicle colours from the fleet register Excel
   Header row (anywhere in the first 15 rows) with Chassis # and Color. Recognised automatically when it also
   has Plate # and one of Salik Tag Id / Mortgage By / RTA Status / Engine # (the fleet register), so it is never
   taken as a quick-update file that would change other details.
   ===================================================================== */
const Colors = {
  head(aoa) { for (let i = 0; i < Math.min(15, aoa.length); i++) { const n = (aoa[i] || []).map(Csv.norm); if (n.some(x => /^chassis(no|number)?$/.test(x)) && n.some(x => /^colou?r$/.test(x))) return i; } return -1; },
  isRegister(aoa) { const h = this.head(aoa); if (h < 0) return false; const n = aoa[h].map(Csv.norm); return n.some(x => /^plate(no|number)?$/.test(x)) && n.some(x => ['saliktagid', 'mortgageby', 'rtastatus', 'engine', 'engineno', 'paymentstatus'].includes(x)); },
  parse(aoa) {
    const h = this.head(aoa); if (h < 0) return [];
    const n = aoa[h].map(Csv.norm), ci = n.findIndex(x => /^chassis(no|number)?$/.test(x)), co = n.findIndex(x => /^colou?r$/.test(x)), pl = n.findIndex(x => /^plate(no|number)?$/.test(x));
    const seen = new Map();
    aoa.slice(h + 1).forEach(r => { const ch = String(r[ci] == null ? '' : r[ci]).trim().toUpperCase(); if (!ch) return;
      seen.set(ch, { chassis: ch, plate: pl >= 0 ? String(r[pl] || '').trim() : '', color: String(r[co] == null ? '' : r[co]).trim() }); });
    return [...seen.values()];
  }
};

/* =====================================================================
   Reports & exports
   ===================================================================== */
const Reports = {
  /** column sets for fleet exports */
  SETS: {
    standard: { label: 'Standard', keys: ['plate', 'name', 'model_year', 'chassis_no', 'status', 'reg_expiry_date', 'salik_tag_id', 'rate_daily', 'rate_weekly', 'rate_monthly'] },
    registration: { label: 'Registration & fines', keys: ['plate', 'name', 'chassis_no', 'status', 'reg_issue_date', 'reg_expiry_date', 'reg_days', 'insurance_company', 'mortgaged_by', 'fines_amount', 'fines_count'] },
    rates: { label: 'Rates', keys: ['plate', 'name', 'model_year', 'status', 'rate_daily', 'rate_weekly', 'rate_monthly', 'deposit_amount', 'km_limit_daily', 'km_limit_monthly', 'extra_km_rate', 'insurance_excess'] },
    full: { label: 'Every field', keys: null }
  },
  col(k) {
    const special = {
      plate: { key: 'plate', label: 'Plate', get: v => v.plate },
      name: { key: 'name', label: 'Vehicle', get: v => V.name(v) },
      status: { key: 'status', label: 'Status', get: v => STATUS[v.status] ? STATUS[v.status].label : v.status },
      reg_days: { key: 'reg_days', label: 'Days left', get: v => v.reg_days },
      wo_open: { key: 'wo_open', label: 'Open WOs', get: v => v.wo_open },
      wo_cost: { key: 'wo_cost', label: 'WO cost', type: 'num' }
    };
    if (special[k]) return special[k];
    const f = FIELD[k];
    return { key: k, label: f.l, type: f.t === 'date' ? 'date' : f.t === 'num' ? 'num' : undefined };
  },
  cols(set) {
    const keys = Reports.SETS[set].keys || ['plate', 'name', 'status'].concat(Csv.keys.filter(k => k !== 'status'), ['fines_amount', 'fines_count', 'wo_open', 'wo_cost']);
    return keys.map(Reports.col);
  },
  rows(scope) {
    if (scope === 'active') return V.active();
    if (scope === 'all') return State.vehicles.slice();
    if (scope.startsWith('status:')) return State.vehicles.filter(v => v.status === scope.slice(7));
    if (scope === 'reg_attention') return V.active().filter(v => v.reg_state === 'expired' || v.reg_state === 'due');
    if (scope === 'fines') return V.active().filter(v => +v.fines_amount > 0);
    return [];
  },
  scopeLabel(scope) {
    if (scope === 'active') return 'Active fleet'; if (scope === 'all') return 'All vehicles on record';
    if (scope.startsWith('status:')) return (STATUS[scope.slice(7)] || {}).label || scope;
    return { reg_attention: 'Registration expired / due', fines: 'Vehicles with traffic fines' }[scope] || scope;
  },
  sortRows(rows) { return rows.slice().sort((a, b) => (a.plate_code || '').localeCompare(b.plate_code || '') || String(a.plate_no || '').padStart(8, '0').localeCompare(String(b.plate_no || '').padStart(8, '0'))); },
  async fleet(scope, set, fmt) {
    const rows = Reports.sortRows(Reports.rows(scope));
    if (!rows.length) return Toast.warn('No vehicles in this selection');
    const cols = Reports.cols(set), title = `Vehicles - ${Reports.scopeLabel(scope)}`, name = `vehicles_${scope.replace(/[^a-z_]/gi, '_')}_${U.todayISO()}`;
    try { await Libs.load(fmt === 'pdf' ? 'pdf' : 'xlsx'); } catch (e) { return Toast.err('Could not load the export library'); }
    if (fmt === 'pdf') return Exporter.pdfTable(title, set === 'full' ? cols.slice(0, 16) : cols, rows, name, `${U.plural(rows.length, 'vehicle')} · ${Reports.SETS[set].label}`);
    Exporter.sheet(cols, rows, name, 'xlsx', title.slice(0, 31));
  },
  /** status × model summary */
  async summary(fmt) {
    const models = [...new Set(State.vehicles.map(V.name))].sort();
    const sts = Object.keys(STATUS).filter(s => State.vehicles.some(v => v.status === s));
    const rows = models.map(m => { const l = State.vehicles.filter(v => V.name(v) === m); const o = { model: m, total: l.length, active: l.filter(v => v.active).length }; sts.forEach(s => { o[s] = l.filter(v => v.status === s).length; }); o.util = o.active ? Math.round((o.rented || 0) / o.active * 100) : 0; return o; });
    const tot = { model: 'TOTAL', total: State.vehicles.length, active: V.active().length }; sts.forEach(s => { tot[s] = State.vehicles.filter(v => v.status === s).length; }); tot.util = tot.active ? Math.round((tot.rented || 0) / tot.active * 100) : 0;
    rows.push(tot);
    const cols = [{ key: 'model', label: 'Model' }, { key: 'total', label: 'Total' }, { key: 'active', label: 'Active' }].concat(sts.map(s => ({ key: s, label: STATUS[s].label })), [{ key: 'util', label: 'Rented %' }]);
    await Libs.load(fmt === 'pdf' ? 'pdf' : 'xlsx');
    if (fmt === 'pdf') return Exporter.pdfTable('Fleet status by model', cols, rows, `fleet_status_${U.todayISO()}`, `${U.plural(State.vehicles.length, 'vehicle')} on record`);
    Exporter.sheet(cols, rows, `fleet_status_${U.todayISO()}`, 'xlsx', 'Status by model');
  },
  async workorders(from, to, fmt) {
    const ws = (State.wos || []).filter(w => w.status !== 'cancelled' && (!from || w.opened_on >= from) && (!to || w.opened_on <= to));
    if (!ws.length) return Toast.warn('No work orders in this period');
    await Libs.load(fmt === 'pdf' ? 'pdf' : 'xlsx');
    const per = {};
    ws.forEach(w => { const k = w.vehicle_id; (per[k] = per[k] || { plate: w.plate, vehicle: w.vehicle, chassis_no: w.chassis_no, n: 0, parts: 0, labour: 0, vat: 0, total: 0 }); const p = per[k]; p.n++; p.parts += +w.parts_total; p.labour += +w.labour_total + +w.other_total - +w.discount; p.vat += +w.vat_amount; p.total += +w.total; });
    const rows = Object.values(per).sort((a, b) => b.total - a.total);
    const cols = [{ key: 'plate', label: 'Plate' }, { key: 'vehicle', label: 'Vehicle' }, { key: 'chassis_no', label: 'Chassis No' }, { key: 'n', label: 'Work orders' }, { key: 'parts', label: 'Parts', type: 'num' }, { key: 'labour', label: 'Labour & other', type: 'num' }, { key: 'vat', label: 'VAT', type: 'num' }, { key: 'total', label: 'Total', type: 'num' }];
    const sub = `${from ? U.fmtDate(from) : 'start'} – ${to ? U.fmtDate(to) : 'today'} · ${U.plural(ws.length, 'work order')} · total ${gen().currency} ${U.money(U.sum(ws, w => +w.total))}`;
    if (fmt === 'pdf') return Exporter.pdfTable('Maintenance cost by vehicle', cols, rows, `maintenance_cost_${U.todayISO()}`, sub);
    // Excel: per-vehicle summary + every work order
    const wb = XLSX.utils.book_new();
    const sheet = (cs, rs) => XLSX.utils.json_to_sheet(rs.map(r => Object.fromEntries(cs.map(c => [c.label, Exporter.value(c, r)]))), { cellDates: true });
    XLSX.utils.book_append_sheet(wb, sheet(cols, rows), 'By vehicle');
    const wcols = [{ key: 'wo_no', label: 'WO No' }, { key: 'plate', label: 'Plate' }, { key: 'vehicle', label: 'Vehicle' }, { key: 'wo_type', label: 'Type', get: w => WO_TYPES[w.wo_type] }, { key: 'title', label: 'Job' }, { key: 'vendor', label: 'Vendor' },
      { key: 'status', label: 'Status', get: w => WO_STATUS[w.status].label }, { key: 'opened_on', label: 'Opened', type: 'date' }, { key: 'completed_on', label: 'Completed', type: 'date' }, { key: 'odometer', label: 'Odometer' },
      { key: 'parts_total', label: 'Parts', type: 'num' }, { key: 'labour_total', label: 'Labour', type: 'num' }, { key: 'other_total', label: 'Other', type: 'num' }, { key: 'discount', label: 'Discount', type: 'num' }, { key: 'vat_amount', label: 'VAT', type: 'num' }, { key: 'total', label: 'Total', type: 'num' }, { key: 'invoice_ref', label: 'Invoice' }];
    XLSX.utils.book_append_sheet(wb, sheet(wcols, ws), 'Work orders');
    XLSX.writeFile(wb, `maintenance_cost_${U.todayISO()}.xlsx`);
  },

  /* ---------------------- single vehicle report ---------------------- */
  async vehicleData(v) {
    const [ev] = await Promise.all([API.call('vc_history', { p_id: v.id }).catch(() => [])]);
    return { ev: ev || [], wos: (State.wos || []).filter(w => w.vehicle_id === v.id) };
  },
  async vehiclePdf(v) {
    try { await Libs.load('pdf'); } catch (e) { return Toast.err('Could not load the PDF library'); }
    const { ev, wos } = await Reports.vehicleData(v);
    const doc = Exporter.pdfDoc('portrait'); if (!doc) return;
    let y = Exporter.pdfHeader(doc, `Vehicle report - ${v.plate} ${V.title(v)}`, `Chassis ${v.chassis_no}`);
    const A = s => Exporter.ascii(String(s == null ? '' : s));
    const kv = (title, pairs) => {
      doc.autoTable({ startY: y + 6, head: [[{ content: A(title), colSpan: 4 }]], body: (function () { const out = []; for (let i = 0; i < pairs.length; i += 2) out.push([A(pairs[i][0]), A(pairs[i][1]), A(pairs[i + 1] ? pairs[i + 1][0] : ''), A(pairs[i + 1] ? pairs[i + 1][1] : '')]); return out; })(),
        theme: 'grid', styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: [79, 70, 229], fontSize: 8.5 }, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 95, textColor: [90, 90, 110] }, 2: { fontStyle: 'bold', cellWidth: 95, textColor: [90, 90, 110] } }, margin: { left: 32, right: 32 } });
      y = doc.lastAutoTable.finalY;
    };
    const val = (k) => Hist.fmt(k, v[k]);
    kv('Vehicle', [['Plate', V.plateFull(v)], ['Make / model', V.title(v)], ['Chassis No', v.chassis_no], ['Fleet No', val('fleet_no')], ['Colour', val('color')], ['Body / fuel', [v.body_type, v.fuel_type, v.transmission].filter(Boolean).join(' / ') || '-'],
      ['Status', `${STATUS[v.status] ? STATUS[v.status].label : v.status} since ${U.fmtDate(new Date(v.status_since))}`], ['Status note', val('status_note')], ['Location', val('location')], ['Odometer', v.odometer ? U.int(v.odometer) + ' km' : '-']]);
    kv('Registration, insurance & fines', [['Registration issue', val('reg_issue_date')], ['Registration expiry', `${val('reg_expiry_date')}${v.reg_days != null ? ` (${v.reg_days < 0 ? 'expired ' + -v.reg_days + 'd ago' : v.reg_days + 'd left'})` : ''}`], ['Insurance', val('insurance_company')], ['Insurance expiry', val('insurance_expiry')], ['Mortgaged by', val('mortgaged_by')], ['Traffic fines', `${U.money(v.fines_amount || 0)} (${v.fines_count || 0})`]]);
    kv('Salik & rates', [['Salik tag ID', val('salik_tag_id')], ['Salik account', val('salik_account_no')], ['Daily rate', val('rate_daily')], ['Weekly rate', val('rate_weekly')], ['Monthly rate', val('rate_monthly')], ['Deposit', val('deposit_amount')], ['KM limit / day', val('km_limit_daily')], ['Extra KM rate', val('extra_km_rate')], ['Insurance excess', val('insurance_excess')]]);
    kv('Service & ownership', [['Last service', `${val('last_service_date')} at ${v.last_service_km ? U.int(v.last_service_km) + ' km' : '-'}`], ['Next service', `${v.next_service_km ? U.int(v.next_service_km) + ' km' : '-'} ${v.next_service_date ? '/ ' + U.fmtDate(v.next_service_date) : ''}`], ['Purchase', `${val('purchase_date')} ${v.purchase_price ? '/ ' + U.money(v.purchase_price) : ''}`], ['Supplier', val('supplier')], ['Sale', `${val('sale_date')} ${v.sale_price ? '/ ' + U.money(v.sale_price) : ''}`], ['Buyer', val('buyer')]]);
    if (v.notes) kv('Notes', [['Notes', v.notes]]);
    if (wos.length) {
      doc.autoTable({ startY: y + 10, head: [['WO No', 'Opened', 'Type', 'Job', 'Vendor', 'Status', 'Total']], body: wos.map(w => [w.wo_no, U.fmtDate(w.opened_on), WO_TYPES[w.wo_type] || w.wo_type, w.title, w.vendor || '', WO_STATUS[w.status].label, U.money(w.total)].map(A)),
        foot: [['', '', '', '', '', 'Total', U.money(U.sum(wos.filter(w => w.status !== 'cancelled'), w => +w.total))]], theme: 'striped', styles: { fontSize: 7.5, cellPadding: 3 }, headStyles: { fillColor: [79, 70, 229] }, footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' }, columnStyles: { 6: { halign: 'right' } }, margin: { left: 32, right: 32 } });
      y = doc.lastAutoTable.finalY;
    }
    if (ev.length) {
      doc.autoTable({ startY: y + 10, head: [['When', 'By', 'What']], body: ev.slice(0, 120).map(e => [U.fmtTS(e.at), e.username || '', e.summary || Hist.label(e.kind)].map(A)), theme: 'striped', styles: { fontSize: 7.5, cellPadding: 3 }, headStyles: { fillColor: [100, 116, 139] }, columnStyles: { 0: { cellWidth: 110 }, 1: { cellWidth: 70 } }, margin: { left: 32, right: 32 } });
    }
    Exporter.pdfFooter(doc);
    doc.save(`vehicle_${(v.plate || v.chassis_no).replace(/\s+/g, '_')}_${U.todayISO()}.pdf`);
  },
  async vehicleXlsx(v) {
    try { await Libs.load('xlsx'); } catch (e) { return Toast.err('Could not load the Excel library'); }
    const { ev, wos } = await Reports.vehicleData(v);
    const wb = XLSX.utils.book_new();
    const det = [['Field', 'Value']].concat([['Plate', v.plate], ['Vehicle', V.title(v)], ['Status', STATUS[v.status] ? STATUS[v.status].label : v.status], ['Status since', U.toJSDate(v.status_since)]],
      FIELDS.filter(f => f.k !== 'status').map(f => [f.l, f.t === 'date' ? (v[f.k] ? U.toJSDate(v[f.k]) : '') : v[f.k] == null ? '' : v[f.k]]), [['Open work orders', v.wo_open || 0], ['Work-order cost', +v.wo_cost || 0]]);
    const ws1 = XLSX.utils.aoa_to_sheet(det, { cellDates: true }); ws1['!cols'] = [{ wch: 24 }, { wch: 44 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Vehicle');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wos.map(w => ({ 'WO No': w.wo_no, Opened: U.toJSDate(w.opened_on), Type: WO_TYPES[w.wo_type], Job: w.title, Vendor: w.vendor || '', Status: WO_STATUS[w.status].label, Odometer: w.odometer || '', Parts: +w.parts_total, Labour: +w.labour_total, VAT: +w.vat_amount, Total: +w.total })), { cellDates: true }), 'Work orders');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ev.map(e => ({ When: new Date(e.at), By: e.username || '', Kind: Hist.label(e.kind), What: e.summary || '' })), { cellDates: true }), 'History');
    XLSX.writeFile(wb, `vehicle_${(v.plate || v.chassis_no).replace(/\s+/g, '_')}_${U.todayISO()}.xlsx`);
  }
};

Views.reports = {
  build(el) {
    const scopes = [['active', `Active fleet (${V.active().length})`], ['all', `All on record (${State.vehicles.length})`]].concat(
      Object.keys(STATUS).filter(s => State.vehicles.some(v => v.status === s)).map(s => [`status:${s}`, `${STATUS[s].label} (${State.vehicles.filter(v => v.status === s).length})`]),
      [['reg_attention', 'Registration expired / due'], ['fines', 'With traffic fines']]);
    const y = new Date().getFullYear();
    el.innerHTML = PCRAed.mark(`<div class="grid g-2 vc-reports">
      <div class="card"><div class="card-head"><div><h3>${icon('car')} Fleet list</h3><p>All cars, or only one status — as Excel or PDF</p></div></div><div class="card-body grid" style="gap:12px">
        <div class="form-grid" style="grid-template-columns:1fr 1fr">
          <label class="field"><span>Vehicles</span><select class="select" id="rpScope">${scopes.map(([k, l]) => `<option value="${k}">${U.esc(l)}</option>`).join('')}</select></label>
          <label class="field"><span>Columns</span><select class="select" id="rpSet">${Object.entries(Reports.SETS).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('')}</select></label></div>
        <div class="btn-group"><button class="btn btn-primary btn-sm" data-rp="fleet:xlsx">${icon('xls')}Excel</button><button class="btn btn-sm" data-rp="fleet:pdf">${icon('pdf')}PDF</button><button class="btn btn-sm" data-rp="fleet:csv">${icon('csv')}Quick-update CSV</button></div></div></div>
      <div class="card"><div class="card-head"><div><h3>${icon('file-check')} Single vehicle report</h3><p>Every detail, work orders and full history</p></div></div><div class="card-body grid" style="gap:12px">
        <label class="field"><span>Vehicle</span><input class="input" id="rpVeh" list="rpVehList" placeholder="Type plate, model or chassis…"><datalist id="rpVehList">${State.vehicles.map(v => `<option value="${U.esc(v.plate + ' · ' + V.title(v) + ' · ' + v.chassis_no)}">`).join('')}</datalist></label>
        <div class="btn-group"><button class="btn btn-primary btn-sm" data-rp="veh:pdf">${icon('pdf')}PDF</button><button class="btn btn-sm" data-rp="veh:xlsx">${icon('xls')}Excel</button><button class="btn btn-sm" data-rp="veh:open">${icon('external')}Open panel</button></div></div></div>
      <div class="card"><div class="card-head"><div><h3>${icon('pie')} Status by model</h3><p>How many cars of each model are available, rented, in the garage…</p></div></div><div class="card-body">
        <div class="btn-group"><button class="btn btn-primary btn-sm" data-rp="sum:xlsx">${icon('xls')}Excel</button><button class="btn btn-sm" data-rp="sum:pdf">${icon('pdf')}PDF</button></div></div></div>
      <div class="card"><div class="card-head"><div><h3>${icon('wrench')} Maintenance cost</h3><p>Work-order cost per vehicle for a period (cancelled excluded)</p></div></div><div class="card-body grid" style="gap:12px">
        <div class="form-grid" style="grid-template-columns:1fr 1fr"><label class="field"><span>From</span><input class="input" type="date" id="rpFrom" value="${y}-01-01"></label><label class="field"><span>To</span><input class="input" type="date" id="rpTo" value="${U.todayISO()}"></label></div>
        <div class="btn-group"><button class="btn btn-primary btn-sm" data-rp="wo:xlsx">${icon('xls')}Excel</button><button class="btn btn-sm" data-rp="wo:pdf">${icon('pdf')}PDF</button></div></div></div>
    </div>`);
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-rp]'); if (!b) return;
      const [what, fmt] = b.dataset.rp.split(':');
      b.disabled = true;
      try {
        if (what === 'fleet') { const sc = $('#rpScope', el).value; if (fmt === 'csv') Csv.download(Reports.sortRows(Reports.rows(sc)), 'vehicles_' + sc.replace(/[^a-z_]/gi, '_')); else await Reports.fleet(sc, $('#rpSet', el).value, fmt); }
        if (what === 'sum') await Reports.summary(fmt);
        if (what === 'wo') await Reports.workorders($('#rpFrom', el).value, $('#rpTo', el).value, fmt);
        if (what === 'veh') {
          const t = $('#rpVeh', el).value.trim(); const ch = t.split(' · ').pop();
          const v = State.vehicles.find(x => x.chassis_no === ch) || State.vehicles.find(x => t && x.search.includes(t.toLowerCase()));
          if (!v) Toast.warn('Choose a vehicle from the list');
          else if (fmt === 'pdf') await Reports.vehiclePdf(v); else if (fmt === 'xlsx') await Reports.vehicleXlsx(v); else Drawer.open(v.id);
        }
      } catch (err) { Toast.err('Report failed', err.message); }
      finally { b.disabled = false; }
    });
  }
};

/* =====================================================================
   Activity · Settings
   ===================================================================== */
Views.activity = {
  build(el) {
    el.innerHTML = PCRAed.mark(`<div class="log-bar">${PCR.Shell.logsBtn('vehicles')}</div><div class="filter-chips" id="acChips"></div><div id="acTable"><div class="skeleton" style="height:200px"></div></div>`);
    const lg = $('[data-logs]', el); if (lg) lg.addEventListener('click', () => PCR.Shell.logs(['vehicles'], () => this.load(el)));
    this.load(el);
  },
  async load(el) {
    try { State.events = await API.call('vc_recent_events', { p_limit: 500 }); }
    catch (e) { $('#acTable', el).innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${U.esc(e.message)}</span></div>`); return; }
    this.kind = this.kind || 'all';
    const draw = () => {
      const ev = State.events || [], kinds = [...new Set(ev.map(e => e.kind))];
      $('#acChips', el).innerHTML = PCRAed.mark(chipsHtml([['all', 'Everything', ev.length, 'indigo']].concat(kinds.map(k => [k, Hist.label(k), ev.filter(e => e.kind === k).length, Hist.tone(k)])), this.kind));
      this.table.setRows(this.kind === 'all' ? ev : ev.filter(e => e.kind === this.kind));
    };
    $('#acTable', el).innerHTML = '';
    this.table = new DataTable($('#acTable', el), {
      title: 'Vehicle activity', exportName: 'vehicle_activity', rowKey: e => e.id, sort: { key: 'at', dir: 'desc' },
      columns: [
        { key: 'at', label: 'When', type: 'date', dt: true, html: e => `${U.fmtTS(e.at)}<span class="cell-sub">${R.ago(e.at)}</span>`, sortGet: e => e.at, get: e => e.at },
        { key: 'plate', label: 'Vehicle', get: e => [e.plate_code, e.plate_no].filter(Boolean).join(' '), html: e => `<span class="plate"><i>${U.esc(e.plate_code || '')}</i>${U.esc(e.plate_no || '—')}</span><span class="cell-sub">${U.esc([e.make, e.model].filter(Boolean).join(' '))}</span>` },
        { key: 'kind', label: 'Type', get: e => Hist.label(e.kind), html: e => `<span class="chip sm t-${Hist.tone(e.kind)}">${Hist.label(e.kind)}</span>` },
        { key: 'summary', label: 'What changed', html: e => U.esc(e.summary || '') },
        { key: 'username', label: 'By' }],
      onRowClick: e => Drawer.open(e.vehicle_id)
    });
    $('#acChips', el).addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { this.kind = c.dataset.chip; draw(); } });
    draw();
  }
};

Views.settings = {
  build(el) {
    const g = gen(), w = Object.assign({ terms: '', show_prices: true, company_name: 'Premium Car Rentals', company_address: '', company_phone: '', company_trn: '' }, State.settings.work_order || {});
    const ro = !can('vc.settings', 'edit') ? 'disabled' : '';
    el.innerHTML = PCRAed.mark(`<div class="grid g-2">
      <div class="card"><div class="card-head"><div><h3>Alerts &amp; defaults</h3><p>Used by the dashboard, badges and work orders</p></div></div><div class="card-body grid" style="gap:14px">
        <div class="form-grid" style="grid-template-columns:1fr 1fr">
          <label class="field"><span>Registration alert (days before expiry)</span><input class="input" type="number" min="1" id="sgReg" value="${g.reg_alert_days}" ${ro}></label>
          <label class="field"><span>Service alert (km before next service)</span><input class="input" type="number" min="0" id="sgSvc" value="${g.service_alert_km}" ${ro}></label>
          <label class="field"><span>First service of a new car (km)</span><input class="input" type="number" min="0" step="500" id="sgFirst" value="${g.first_service_km}" ${ro}><small class="muted">Set by itself on a car without a service, with no mileage or less than this. 0 = off</small></label>
          <label class="field"><span>Default VAT % on work orders</span><input class="input" type="number" min="0" step="0.01" id="sgVat" value="${g.vat_rate}" ${ro}></label>
          <label class="field"><span>Currency</span><input class="input" id="sgCur" value="${U.esc(g.currency)}" maxlength="5" ${ro}></label>
          <label class="field"><span>Renewals without passing (after the first registration)</span><input class="input" type="number" min="0" max="10" step="1" id="sgPass" value="${U.esc(String(g.passing_free_renewals))}" ${ro}><small class="muted">2 = bought 2024 → 2025 and 2026 renewals free, passing from the 2027 renewal</small></label>
          <label class="field"><span>Brands that need passing at every renewal</span><input class="input" id="sgPassBrands" value="${U.esc(g.passing_every_year_brands || '')}" placeholder="e.g. KAIYI, JETOUR" ${ro}><small class="muted">Comma separated, as the make is written in the RTA file</small></label>
        </div>
        ${ro ? '' : `<div><button class="btn btn-primary btn-sm" id="sgSave1">${icon('check')}Save</button></div>`}</div></div>
      <div class="card"><div class="card-head"><div><h3>Printed work order</h3><p>Header and terms on every printed work order</p></div></div><div class="card-body grid" style="gap:14px">
        <div class="form-grid" style="grid-template-columns:1fr 1fr">
          <label class="field"><span>Company name</span><input class="input" id="sgCo" value="${U.esc(w.company_name)}" ${ro}></label>
          <label class="field"><span>Phone</span><input class="input" id="sgPh" value="${U.esc(w.company_phone)}" ${ro}></label>
          <label class="field"><span>Address</span><input class="input" id="sgAd" value="${U.esc(w.company_address)}" ${ro}></label>
          <label class="field"><span>TRN</span><input class="input" id="sgTrn" value="${U.esc(w.company_trn)}" ${ro}></label>
        </div>
        <label class="field"><span>Terms / instructions for the workshop</span><textarea class="input" id="sgTerms" rows="3" ${ro}>${U.esc(w.terms)}</textarea></label>
        <label class="switch"><input type="checkbox" id="sgPrices" ${w.show_prices !== false ? 'checked' : ''} ${ro}><i></i><span>Show prices and totals on the printed work order</span></label>
        ${ro ? '' : `<div><button class="btn btn-primary btn-sm" id="sgSave2">${icon('check')}Save</button></div>`}</div></div>
      <div class="card"><div class="card-head"><div><h3>Your account</h3><p>${U.esc(State.user.full_name || State.user.username)} · @${U.esc(State.user.username)} · ${canEdit() ? 'can edit' : 'view only'}</p></div></div><div class="card-body grid" style="gap:12px">
        <div class="form-grid" style="grid-template-columns:1fr 1fr 1fr">
          <label class="field"><span>Current password</span><input class="input" type="password" id="pwOld" autocomplete="current-password"></label>
          <label class="field"><span>New password</span><input class="input" type="password" id="pwNew" autocomplete="new-password"></label>
          <label class="field"><span>Repeat new password</span><input class="input" type="password" id="pwNew2" autocomplete="new-password"></label></div>
        <div><button class="btn btn-sm" id="pwSave">${icon('key')}Change password</button></div>
        <p class="small muted">One password for every module. At least 8 characters.</p></div></div>
      <div class="card"><div class="card-head"><div><h3>Users &amp; access</h3><p>One sign-in for every module</p></div></div><div class="card-body grid" style="gap:12px">
        <p class="muted">Each user gets <b>No access</b>, <b>View</b> or <b>Edit</b> for the Vehicles Center. View = see everything and download reports. Edit = add vehicles, import files, change status, rates, Salik tags and work orders. Deleting vehicles or work orders is for administrators only.</p>
        ${isAdmin() ? `<div><a class="btn btn-primary btn-sm" href="${ROOT}users/#/users">${icon('users')}Manage users</a></div>` : `<div><a class="btn btn-sm" href="${ROOT}users/#/me">${icon('user')}My account &amp; access</a></div>`}</div></div>
    </div>`);
    const s1 = $('#sgSave1', el);
    if (s1) s1.addEventListener('click', () => this.save('general', Object.assign({}, State.settings.general || {}, { reg_alert_days: +$('#sgReg', el).value || 30, service_alert_km: +$('#sgSvc', el).value || 0, first_service_km: $('#sgFirst', el).value === '' ? 10000 : Math.max(0, Math.round(+$('#sgFirst', el).value)), vat_rate: +$('#sgVat', el).value || 0, currency: $('#sgCur', el).value.trim() || 'AED', passing_free_renewals: $('#sgPass', el).value === '' ? 2 : Math.max(0, Math.round(+$('#sgPass', el).value)), passing_every_year_brands: $('#sgPassBrands', el).value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean).join(', ') })));
    const s2 = $('#sgSave2', el);
    if (s2) s2.addEventListener('click', () => this.save('work_order', { company_name: $('#sgCo', el).value.trim(), company_phone: $('#sgPh', el).value.trim(), company_address: $('#sgAd', el).value.trim(), company_trn: $('#sgTrn', el).value.trim(), terms: $('#sgTerms', el).value.trim(), show_prices: $('#sgPrices', el).checked }));
    $('#pwSave', el).addEventListener('click', async () => {
      const o = $('#pwOld', el).value, n = $('#pwNew', el).value, n2 = $('#pwNew2', el).value;
      if (n.length < 8) return Toast.warn('The new password must be at least 8 characters');
      if (n !== n2) return Toast.warn('The new passwords do not match');
      try { await API.call('dw_change_password', { p_old: o, p_new: n }); Toast.ok('Password changed'); ['#pwOld', '#pwNew', '#pwNew2'].forEach(s => { $(s, el).value = ''; }); }
      catch (e) { Toast.err('Password not changed', e.message); }
    });
  },
  async save(key, value) {
    try { State.settings = await API.call('vc_save_settings', { p_key: key, p_value: value }); V.set(State.vehicles); App.badges(); Toast.ok('Settings saved'); }
    catch (e) { Toast.err('Could not save', e.message); }
  }
};

/* =====================================================================
   Boot
   ===================================================================== */
global.VC = { App, State, V, Views, Drawer, WO, Forms, Reports, Rta, Csv, Cards, Reg, Side, R, Pop, RegRent, Hist, can, canEdit, gen, chipsHtml, STATUS, WO_STATUS, WO_TYPES, PRIORITY, VIEW_META };
global.VCCards = Cards;
if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded', () => App.boot());   // after maintenance.js (deferred)
else App.boot();
})(window);
