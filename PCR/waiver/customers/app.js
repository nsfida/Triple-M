/* =====================================================================
   PRS · Customers Base  (customers/app.js)
   ---------------------------------------------------------------------
   The central customer database: customer profiles with their identity
   and driving documents, companies (many-to-many), additional drivers,
   incomplete-profile follow-up, Excel import with duplicate checks and
   one search across everything.

   Views (hash routes)
     #/dashboard                 figures, completeness, expiring documents
     #/customers/<all|residents|tourists|company|unclassified>
     #/incomplete                profiles with required information missing
     #/drivers                   every additional driver
     #/companies, #/company/<id> companies and their customers
     #/customer/<id>             full profile (also for additional drivers)
     #/import                    Excel import wizard
     #/archived, #/activity

   Database: migrations/SQL_012.sql (schema "cu", functions cu_*).
   Countries: customers/countries.js (window.PCRCountries).
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable, Exporter, Libs, Perms, Shell, Theme, ROOT, Cache, Skel, FileView } = global.PCR;
const C = global.PCRCountries;

/* ------------------------------ vocabularies ------------------------------ */
const CAT = {
  resident: { label: 'UAE Resident', short: 'Resident', tone: 'teal', icon: 'idcard' },
  tourist: { label: 'Tourist', short: 'Tourist', tone: 'sky', icon: 'globe' },
  none: { label: 'Needs classification', short: 'Unclassified', tone: 'slate', icon: 'alert' }
};
const MISSING = {
  name: ['Customer name', 'general', 'name'],
  mobile: ['Mobile number', 'general', 'mobile_no'],
  nationality: ['Nationality', 'general', 'nationality'],
  email_invalid: ['Email address is not valid', 'general', 'email'],
  documents: ['Identity documents / category', 'documents', null],
  eid_no: ['Emirates ID number', 'documents', 'eid_no'],
  eid_invalid: ['Emirates ID number is not valid', 'documents', 'eid_no'],
  eid_expiry: ['Emirates ID expiry date', 'documents', 'eid_expiry'],
  dl_no: ['UAE driving licence (required with an Emirates ID)', 'documents', 'dl_no'],
  licence: ['Driving licence (UAE, foreign or international)', 'documents', 'dl_no'],
  dl_expiry: ['UAE driving licence expiry date', 'documents', 'dl_expiry'],
  passport_no: ['Passport number', 'documents', 'passport_no'],
  passport_expiry: ['Passport expiry date', 'documents', 'passport_expiry'],
  idl_no: ['International driving licence number', 'documents', 'idl_no'],
  idl_expiry: ['International driving licence expiry date', 'documents', 'idl_expiry'],
  licence_country: ['Driving licence: issued in the UAE or in another country?', 'documents', 'dl_no']   // v111
};
// optional fields worth having (never make a profile incomplete)
const GENDER = { male: 'Male', female: 'Female' };
const OPTIONAL = { email: 'Email address', whatsapp: 'WhatsApp number', residence: 'Country of residence', dob: 'Date of birth', address: 'Residence address' };
const PASSPORT_TYPES = ['Ordinary passport', 'Diplomatic passport', 'Official / service passport', 'UN passport', 'Travel document'];
const IDL_TYPES = ['International Driving Permit', 'Home country licence', 'GCC licence'];
const ID2_TYPES = ['GCC ID card', 'Visit visa', 'Residence visa', 'National ID card', 'Other'];
const DOCS = {
  eid: { label: 'Emirates ID', icon: 'idcard', cat: 'resident', no: 'eid_no', issue: 'eid_issue', expiry: 'eid_expiry', country: 'eid_country', defCountry: 'AE' },
  dl: { label: 'UAE driving licence', icon: 'steering', cat: 'resident', no: 'dl_no', issue: 'dl_issue', expiry: 'dl_expiry', country: 'dl_country', defCountry: 'AE' },
  passport: { label: 'Passport', icon: 'passport', cat: 'tourist', no: 'passport_no', issue: 'passport_issue', expiry: 'passport_expiry', country: 'passport_country', type: 'passport_type', types: PASSPORT_TYPES },
  idl: { label: 'International driving licence', icon: 'steering', cat: 'tourist', no: 'idl_no', issue: 'idl_issue', expiry: 'idl_expiry', country: 'idl_country', type: 'idl_type', types: IDL_TYPES },
  id2: { label: 'Other ID', icon: 'idcard', no: 'id2_no', expiry: 'id2_expiry', country: 'id2_country', type: 'id2_type', types: ID2_TYPES }
};
const EXPIRY_SOON = 30;

/* ------------------------------ state ------------------------------ */
const S = {
  me: null, rows: [], byId: new Map(), companies: [], compById: new Map(), archivedCount: 0,
  loaded: false, missingSql: false, view: null, tables: {}, filters: {}, profile: null, company: null, imp: null
};
const can = (area, action = 'view') => Perms.can(S.me, area, action);
// v118: a contact corrected in a message is taken over in the list and in the open profile
document.addEventListener('pcr:contact', e => { const d = e.detail || {}, c = d.customer_id && S.byId.get(d.customer_id); if (!c) return; if (d.whatsapp) c.whatsapp = d.whatsapp; if (d.email) c.email = d.email; if (S.drawer === 'customer' && S.drawerId === d.customer_id) App.refreshView(); });
const canC = a => can('cu.customers', a);
const canCo = a => can('cu.companies', a);
const today = () => U.todayISO();
const esc = U.esc;

/* ------------------------------ helpers ------------------------------ */
function phoneText(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  if (!d) return '';
  const sp = C.splitDial(d);
  if (!sp) return '+' + d;
  const no = sp.no;
  const g = sp.cc === '971' && no.length === 9 ? no.replace(/^(\d{2})(\d{3})(\d{4})$/, '$1 $2 $3') : no.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `+${sp.cc} ${g}`;
}
function docState(expiry) {
  if (!expiry) return { s: 'none' };
  const days = Math.round((new Date(String(expiry).slice(0, 10) + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
  return { s: days < 0 ? 'expired' : days <= EXPIRY_SOON ? 'soon' : 'ok', days };
}
function expiryChip(expiry, short) {
  const st = docState(expiry);
  if (st.s === 'none') return '';
  if (st.s === 'expired') return `<span class="chip sm t-rose" title="Expired ${esc(U.fmtDate(expiry))}">${short ? 'Expired' : `Expired ${Math.abs(st.days) > 60 ? U.fmtDate(expiry) : Math.abs(st.days) + 'd ago'}`}</span>`;
  if (st.s === 'soon') return `<span class="chip sm t-amber" title="Expires ${esc(U.fmtDate(expiry))}">${st.days === 0 ? 'Expires today' : `${st.days}d left`}</span>`;
  return short ? '' : `<span class="chip sm t-green plain" title="Valid">Valid</span>`;
}
const catOf = c => CAT[c.category] || CAT.none;
function catChip(c, small) {
  const k = catOf(c);
  const unverified = c.category && !c.verified;
  return `<span class="chip ${small ? 'sm' : ''} t-${k.tone} cu-cat" title="${unverified ? 'Chosen on the form — documents not entered yet' : k.label}">${small ? k.short : k.label}${unverified ? ' ·?' : ''}</span>`;
}
function avatar(c, cls = '') {
  const k = catOf(c);
  return `<span class="cu-av t-${k.tone} ${cls}">${esc(U.initials(c.name || '?'))}${c.driver_of ? `<i title="Additional driver">${icon('steering')}</i>` : ''}</span>`;
}
const countryText = code => code ? `${esc(C.name(code))}` : '';
const countryCell = code => code ? `<span class="cu-cc">${esc(code)}</span>${esc(C.name(code))}` : '<span class="muted">—</span>';
// documents rule (same as cu.doc_rules in the database): an Emirates ID makes a UAE resident, who needs a UAE driving
// licence. Without an Emirates ID the customer is a tourist: passport + a UAE driving licence OR a foreign /
// international licence (either is enough).
function docRules(d, chosen) {
  const k = d.eid_no ? 'resident' : (d.passport_no || d.idl_no) ? 'tourist' : d.dl_no ? (chosen || 'resident') : chosen;
  const miss = [];
  if (!k) miss.push('documents');
  else if (k === 'resident') { if (!d.eid_no) miss.push('eid_no'); else if (!eidOk(d.eid_no)) miss.push('eid_invalid'); if (!d.eid_expiry) miss.push('eid_expiry'); if (!d.dl_no) miss.push('dl_no'); if (!d.dl_expiry) miss.push('dl_expiry'); }
  else { if (!d.passport_no) miss.push('passport_no'); if (!d.passport_expiry) miss.push('passport_expiry');
    if (d.dl_no) { if (!d.dl_expiry) miss.push('dl_expiry'); } else if (d.idl_no) { if (!d.idl_expiry) miss.push('idl_expiry'); } else miss.push('licence'); }
  return { k: k || '', miss };
}
function missingList(c) { return (c.missing || []).map(k => (MISSING[k] || [k])[0]); }
function requiredTotal(c) { return c.category ? 7 : 4; }
function completion(c) { const t = requiredTotal(c); return Math.max(0, Math.round((1 - (c.missing || []).length / t) * 100)); }
function optionalMissing(c) {
  const o = [];
  if (!c.email) o.push(OPTIONAL.email);
  if (!c.residence && !c.residence_country) o.push(OPTIONAL.residence);
  if (!c.dob) o.push(OPTIONAL.dob);
  return o;
}
function ring(pct, size = 46) {
  const r = (size - 6) / 2, cir = 2 * Math.PI * r, off = cir * (1 - pct / 100);
  const tone = pct >= 100 ? 'var(--green)' : pct >= 60 ? 'var(--amber)' : 'var(--rose)';
  return `<svg class="cu-ring" width="${size}" height="${size}" style="width:${size}px;height:${size}px" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--border)" stroke-width="5"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${tone}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${cir.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle">${pct}%</text></svg>`;
}
function profileChip(c) {
  if (c.complete) return `<span class="chip sm t-green">Complete</span>`;
  const m = missingList(c);
  return `<span class="chip sm t-amber" title="Missing: ${esc(m.join(', '))}">${m.length} missing</span>`;
}
function ago(v) {
  if (!v) return '';
  const s = (Date.now() - new Date(v)) / 1000;
  if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago'; if (s < 86400 * 30) return Math.round(s / 86400) + ' days ago';
  return U.fmtDate(v);
}
function errMsg(e) {
  const m = (e && e.message) || String(e);
  return /cu_[a-z_]+|schema cache|function .* does not exist/i.test(m) ? 'The Customers Base needs migrations/SQL_012.sql to be run in Supabase first.' : m;
}

/* ------------------------------ loading progress (thin bar + count under the page header) ------------------------------ */
const Progress = {
  el() { let e = $('#cuProg'); if (!e) { e = document.createElement('div'); e.id = 'cuProg'; e.className = 'cu-prog'; e.hidden = true;
    e.innerHTML = '<div class="cu-prog-bar"><i></i></div><span></span>'; const v = $('#views'); if (v) v.prepend(e); } return e; },
  start(label) { const e = this.el(); this.label = label; e.hidden = false; e.classList.remove('done'); $('i', e).style.width = '4%'; $('span', e).textContent = label; },
  set(n, total) { const e = this.el(); $('i', e).style.width = total ? Math.max(4, Math.min(100, Math.round(n / total * 100))) + '%' : '50%';
    $('span', e).textContent = `${this.label} ${U.int(n)}${total ? ' of ' + U.int(total) : ''}`; },
  done() { const e = $('#cuProg'); if (!e || e.hidden) return; $('i', e).style.width = '100%'; e.classList.add('done'); setTimeout(() => { e.hidden = true; }, 600); }
};

/* ------------------------------ data ------------------------------ */
const Data = {
  // The list is kept in this browser (IndexedDB) and shown at once; the server sends only what changed since
  // (cu_index_delta, SQL_040). Full reload: first visit, every 6 h, Refresh button, or when the delta is missing.
  cacheKey() { return 'cu_index:' + ((S.me && S.me.username) || ''); },
  apply(r, base) {
    const cols = r.cols;
    S.companies = r.companies || [];
    S.compById = new Map(S.companies.map(co => [co.id, co]));
    const toObj = a => { const o = {}; cols.forEach((k, i) => { o[k] = a[i]; }); return o; };
    let rows;
    if (base) {                                       // cached rows + changed rows − removed ids
      const keep = new Set(r.ids || []), byId = new Map(base.map(a => [a[0], a]));
      (r.rows || []).forEach(a => byId.set(a[0], a));
      rows = [...byId.values()].filter(a => keep.has(a[0]));
      rows.sort((x, y) => String(x[2] || '').localeCompare(String(y[2] || '')));
    } else rows = r.rows || [];
    S.rawRows = rows; S.cols = cols;
    S.rows = rows.map(toObj);
    S.byId = new Map(S.rows.map(c => [c.id, c]));
    S.rows.forEach(c => this.enrich(c));
    S.archivedCount = r.archived || 0;
    S.loaded = true; S.missingSql = false; S.loadError = null;
    this.badges();
  },
  async save(r) { await Cache.set(this.cacheKey(), { at: r.now || new Date().toISOString(), full: r.full_at || r.now, cols: S.cols, rows: S.rawRows, companies: S.companies, archived: S.archivedCount }); },
  // v83: never leave the page empty. A list kept in this browser is shown at once (even when older than 6 h — it is
  // then refreshed in the background). Without one, the list appears after the first part (1,000 customers) and the
  // rest is added part by part while you work; a bar shows the progress. If loading fails but a list is shown, it stays.
  async load(manual, onUpdate) {
    const btn = $('#refreshBtn'); if (btn) btn.disabled = true;
    let shown = false;
    try {
      const c = manual ? null : await Cache.get(this.cacheKey());
      if (c && c.rows && c.at) {
        this.apply({ cols: c.cols, rows: c.rows, companies: c.companies, archived: c.archived }); shown = true;   // at once from this browser
        const fresh = Date.now() - new Date(c.full || c.at).getTime() < 6 * 3600 * 1000 && (c.cols || []).includes('gender');
        const bg = fresh
          ? API.call('cu_index_delta', { p_since: c.at }).then(async r => {           // only what changed since
              if (r.rows.length || (r.ids || []).length !== c.rows.length || JSON.stringify(r.companies) !== JSON.stringify(c.companies) || r.archived !== c.archived) {
                this.apply(r, c.rows); if (onUpdate) onUpdate();
              }
              await this.save({ now: r.now, full_at: c.full || c.at });
            }).catch(() => this.full({ background: true }).then(() => onUpdate && onUpdate()))
          : this.full({ background: true }).then(() => onUpdate && onUpdate());      // older than 6 h: refresh behind the list
        bg.catch(e => { Progress.done(); Toast.warn('Showing the list saved in this browser', 'It could not be refreshed: ' + errMsg(e)); });
        if (!onUpdate) await bg.catch(() => {});
      } else {
        if (manual && S.rows && S.rows.length) await this.full({ background: true });   // Refresh: the current list stays until the new one is complete
        else await this.full({ onFirst: () => { shown = true; if (onUpdate) onUpdate('first'); }, onPart: () => onUpdate && onUpdate('part') });
      }
      if (manual === true) Toast.ok('Customers reloaded', `${U.int(S.rows.filter(x => !x.driver_of).length)} customers`);
    } catch (e) {
      Progress.done();
      S.loaded = true;
      if (/cu_index|schema cache|does not exist|Could not find/i.test(e.message || '') && !/read-only|permission/i.test(e.message || '')) S.missingSql = true;
      else if (shown || (S.rows && S.rows.length)) { S.partial = false; Toast.err('The customer list is not complete', errMsg(e) + ' — press Refresh to try again.'); }
      else { S.loadError = errMsg(e); Toast.err('Could not load the Customers Base', S.loadError); }
    } finally { if (btn) btn.disabled = false; }
  },
  // the full list in parts (cu_index_page, SQL_053/055): a small first part so something shows quickly, then 2,500 at a
  // time. Each part is tried twice. Without SQL_053 it falls back to the single cu_index call.
  async full(o = {}) {
    const t = new Date().toISOString();
    const part = async (after, lim) => { try { return await API.call('cu_index_page', { p_after: after, p_limit: lim }); }
      catch (e) { if (/cu_index_page|schema cache|does not exist|Could not find|SESSION_EXPIRED|session/i.test(e.message || '')) throw e; await new Promise(r => setTimeout(r, 800)); return API.call('cu_index_page', { p_after: after, p_limit: lim }); } };
    let r;
    try {
      let after = 0, first = null, rows = [];
      Progress.start(o.background ? 'Updating the customer list…' : 'Loading customers…');
      for (let i = 0; i < 200; i++) {
        const pg = await part(after, i === 0 ? 1000 : 2500);
        if (!first) first = pg; rows = rows.concat(pg.rows || []);
        const total = first.total || null, more = pg.more && pg.last;
        Progress.set(rows.length, total);
        if (!o.background && more) {                               // show what is here; the rest follows
          const sorted = rows.slice().sort((x, y) => String(x[2] || '').localeCompare(String(y[2] || '')));
          this.apply({ cols: first.cols, rows: sorted, companies: first.companies, archived: first.archived });
          S.partial = { loaded: rows.length, total };
          if (i === 0 && o.onFirst) o.onFirst(); else if (o.onPart) o.onPart();
        }
        if (!more) break; after = pg.last;
      }
      rows.sort((x, y) => String(x[2] || '').localeCompare(String(y[2] || '')));
      r = { cols: first.cols, rows, companies: first.companies, archived: first.archived };
    } catch (e) {
      if (!/cu_index_page|schema cache|does not exist|Could not find/i.test(e.message || '') || /read-only/i.test(e.message || '')) throw e;
      r = await API.call('cu_index');
    }
    S.partial = false;
    this.apply(r); Progress.done(); await this.save({ now: t, full_at: t });
    if (!o.background && o.onPart) o.onPart('done');
  },
  enrich(c) {
    c.companies = c.companies || [];
    c.companyNames = c.companies.map(id => (S.compById.get(id) || {}).name).filter(Boolean);
    const main = c.driver_of ? S.byId.get(c.driver_of) : null;
    c.mainName = main ? main.name : '';
    const docs = [['Emirates ID', c.eid_expiry], ['UAE driving licence', c.dl_expiry], ['Passport', c.passport_expiry], ['International licence', c.idl_expiry]].filter(x => x[1]);
    c.expired = docs.filter(x => docState(x[1]).s === 'expired').map(x => x[0]);
    c.expiring = docs.filter(x => docState(x[1]).s === 'soon').map(x => x[0]);
    c.docState = c.expired.length ? 'expired' : c.expiring.length ? 'soon' : docs.length ? 'ok' : 'none';
    c.search = [c.name, c.email, c.mobile, c.mobile && c.mobile.replace(/^971/, '0'), c.whatsapp, c.eid_no, c.eid_no && c.eid_no.replace(/\D/g, ''), c.dl_no, c.passport_no, c.idl_no, c.id2_no,
      c.caryaati_id, C.name(c.nationality), c.nationality, C.name(c.residence), c.companyNames.join(' '), c.mainName, catOf(c).label].filter(Boolean).join(' ').toLowerCase();
    return c;
  },
  upsert(full) {
    // a row from cu_save / cu_get → index shape
    const prev = S.byId.get(full.id) || {};
    const c = Object.assign(prev, {
      id: full.id, driver_of: full.driver_of, name: full.name, email: full.email,
      mobile: full.mobile_no ? (full.mobile_cc || '') + full.mobile_no : null,
      whatsapp: full.whatsapp_no ? (full.whatsapp_cc || '') + full.whatsapp_no : null,
      nationality: full.nationality, residence: full.residence_country, category: full.category, verified: full.category_verified,
      doc_type: full.doc_type, complete: full.complete, missing: full.missing, eid_no: full.eid_no, eid_expiry: full.eid_expiry,
      dl_no: full.dl_no, dl_expiry: full.dl_expiry, passport_no: full.passport_no, passport_expiry: full.passport_expiry,
      idl_no: full.idl_no, idl_expiry: full.idl_expiry, id2_type: full.id2_type, id2_no: full.id2_no, caryaati_id: full.caryaati_id,
      updated_at: full.updated_at, created_at: full.created_at, source: full.source, dob: full.dob, gender: full.gender
    });
    if (full.archived) { S.rows = S.rows.filter(x => x.id !== full.id); S.byId.delete(full.id); }
    else if (!S.byId.has(full.id)) { c.companies = c.companies || []; c.drivers = 0; S.rows.push(c); S.byId.set(c.id, c); }
    if (c.driver_of && S.byId.get(c.driver_of)) S.byId.get(c.driver_of).drivers = S.rows.filter(x => x.driver_of === c.driver_of).length;
    this.enrich(c);
    this.badges();
    return c;
  },
  mains: () => S.rows.filter(c => !c.driver_of),
  drivers: () => S.rows.filter(c => c.driver_of),
  badges() {
    const m = this.mains();
    const set = (k, n) => { const b = $(`[data-badge="${k}"]`); if (b) b.textContent = n ? U.int(n) : ''; };
    set('all', m.length); set('residents', m.filter(c => c.category === 'resident').length); set('tourists', m.filter(c => c.category === 'tourist').length);
    set('company', m.filter(c => c.companies.length).length); set('incomplete', m.filter(c => !c.complete).length);
    set('drivers', this.drivers().length); set('companies', S.companies.length); set('archived', S.archivedCount);
  }
};

/* ------------------------------ app shell ------------------------------ */
const VIEW_META = {
  dashboard: ['Customers Base', 'Customers, documents, companies and additional drivers'],
  customers: ['Customers', 'Every customer profile'],
  incomplete: ['Incomplete profiles', 'Customers with required information missing — complete them here'],
  drivers: ['Additional drivers', 'Authorised drivers registered under a main customer'],
  companies: ['Companies', 'Registered companies and the customers assigned to them'],
  company: ['Company', 'Company profile and its customers'],
  customer: ['Customer profile', 'Personal details, documents, companies and additional drivers'],
  import: ['Excel import', 'Create customer profiles in bulk — checked before anything is saved'],
  archived: ['Archived', 'Customers and drivers removed from the lists (nothing is deleted)'],
  activity: ['Activity', 'Every change in the Customers Base']
};
const LIST_TABS = {
  all: ['All customers', 'Every customer in the Customers Base', () => true],
  residents: ['UAE residents', 'Customers with Emirates ID / UAE driving licence', c => c.category === 'resident'],
  tourists: ['Tourists', 'Customers with passport / international driving licence', c => c.category === 'tourist'],
  company: ['Company customers', 'Customers assigned to a registered company', c => c.companies.length > 0],
  unclassified: ['Needs classification', 'No identity documents yet — add them to classify the customer', c => !c.category]
};
const App = {
  async boot() {
    Exporter.meta = () => ({ company: 'Premium Car Rentals', user: S.me ? S.me.username : '', brand: 'Customers Base' });
    API.onExpired = () => { API.clearSession(); location.replace(ROOT + '?expired=1&next=' + encodeURIComponent('customers/' + location.hash)); };
    try { API.init(); } catch (e) { this.hideBoot(); return Toast.err(e.message); }
    const s = API.loadSession();
    if (!s || !s.token) { location.replace(ROOT + '?next=' + encodeURIComponent('customers/' + location.hash)); return; }
    const toLogin = () => location.replace(ROOT + '?next=' + encodeURIComponent('customers/' + location.hash));
    S.me = await API.fastSession(toLogin);
    if (!S.me) { API.clearSession(); toLogin(); return; }
    if (!Perms.module(S.me, 'cu')) { location.replace(ROOT + '?denied=cu'); return; }
    $('#app').hidden = false;
    await Shell.mount('cu', S.me);
    try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
    $('#addCustomerBtn').hidden = !canC('add');
    $('#addCompanyBtn').hidden = !canCo('add');
    $$('[data-need="import"]').forEach(a => { a.hidden = !canC('import'); });
    $$('[data-need="activity"]').forEach(a => { a.hidden = !can('cu.activity'); });
    $$('a[href="#/companies"]').forEach(a => { a.hidden = !canCo('view'); });
    this.bind();
    // skeleton while the list loads (only the first visit waits for the server — later visits start from this browser)
    const vw = $('#views'); const sk = document.createElement('div'); sk.className = 'cu-boot-sk';
    sk.innerHTML = PCRAed.mark(`<div class="cu-sk-kpis">${'<div class="skeleton" style="height:96px"></div>'.repeat(4)}</div><div class="card" style="margin-top:12px;padding:14px">${Skel.table(10)}</div>`);
    if (vw) vw.prepend(sk); this.hideBoot();
    let routed = false;
    await Data.load(false, what => { if (!routed) { routed = true; sk.remove(); this.route(); } else this.refreshView(); });
    sk.remove();
    if (!routed) this.route();
  },
  hideBoot() { const b = $('#boot'); if (!b) return; b.classList.add('out'); setTimeout(() => b.remove(), 350); },
  bind() {
    window.addEventListener('hashchange', () => this.route());
    Theme.bindButton($('#themeBtn'));
    $('#refreshBtn').addEventListener('click', async () => { await Data.load(true); this.route(true); });
    $('#sideCollapse').addEventListener('click', () => { const c = $('#app').classList.toggle('collapsed'); try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ } });
    $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('menu-open'));
    $('#nav').addEventListener('click', () => $('#app').classList.remove('menu-open'));
    $('#addCustomerBtn').addEventListener('click', () => Form.customer(null));
    $('#addCompanyBtn').addEventListener('click', () => Form.company(null));
    Search.bind();
    document.addEventListener('keydown', e => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && $('#modalWrap').hidden && !Side.top()) { e.preventDefault(); $('#gsInput').focus(); }
    });
    // any element with data-open-customer / data-open-company opens it (Ctrl+click = new tab)
    document.addEventListener('click', e => {
      const a = e.target.closest('[data-open-customer],[data-open-company]');
      if (!a || e.target.closest('button:not([data-open-customer]):not([data-open-company]), input, select, label')) return;
      const href = a.dataset.openCustomer ? '#/customer/' + a.dataset.openCustomer : '#/company/' + a.dataset.openCompany;
      if (e.ctrlKey || e.metaKey) { window.open(location.pathname + href, '_blank'); return; }
      e.preventDefault(); location.hash = href;
    });
  },
  route(force) {
    const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
    let v = parts[0] || 'dashboard';
    if (!VIEW_META[v]) v = 'dashboard';
    if (v === 'import' && !canC('import')) v = 'dashboard';
    if (v === 'activity' && !can('cu.activity')) v = 'dashboard';
    if ((v === 'companies' || v === 'company') && !canCo('view')) v = 'dashboard';
    // v33: a customer / company profile opens in a side panel over the list
    if (v === 'customer' || v === 'company') {
      if (S.missingSql) { this.showView('dashboard', [], force); return; }
      if (!S.underView) { S.underHash = v === 'company' ? '#/companies' : '#/customers/all'; this.showView(v === 'company' ? 'companies' : 'customers', v === 'company' ? [] : ['all']); }
      else if (force) this.showView(S.underView, S.underParts, 'keep');
      this.openProfile(v, parts.slice(1), force);
      return;
    }
    if (Side.isOpen('view')) Side.close('view', true);
    S.drawer = null;
    S.underHash = location.hash || '#/dashboard';
    this.showView(v, parts.slice(1), force);
  },
  showView(v, rest, force) {
    S.view = v; S.underView = v; S.underParts = rest;
    const navKey = v === 'customers' ? (rest[0] || 'all') : v;
    $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === navKey));
    $$('.view').forEach(sec => sec.classList.toggle('active', sec.id === 'view-' + v));
    let meta = VIEW_META[v];
    if (v === 'customers') { const t = LIST_TABS[rest[0]] || LIST_TABS.all; meta = [t[0], t[1]]; }
    $('#pageTitle').textContent = meta[0]; $('#pageSub').textContent = meta[1];
    Shell.title(meta[0]);
    const el = $('#view-' + v);
    if (S.missingSql) { el.innerHTML = PCRAed.mark(missingHtml()); return; }
    Views[v](el, rest, force);
    if (force !== 'keep') { $('.views').scrollTop = 0; window.scrollTo(0, 0); }
  },
  openProfile(v, rest, force) {
    const id = +rest[0];
    const fresh = !Side.isOpen('view') || S.drawer !== v || S.drawerId !== id;
    S.drawer = v; S.drawerId = id;
    if (!Side.isOpen('view')) {
      Side.open('view', { size: 'cu-side-profile', title: v === 'company' ? 'Company' : 'Customer profile', sub: '',
        body: '<div class="skeleton" style="height:140px"></div><div class="skeleton" style="height:320px"></div>',
        onClose: () => { S.drawer = null; S.drawerId = null; if (/^#\/(customer|company)\//.test(location.hash)) location.hash = S.underHash || '#/customers/all'; } });
    }
    const body = Side.body('view');
    if (fresh && force !== 'keep') body.scrollTop = 0;
    Views[v](body, rest, force);
  },
  refreshView() { if (S.drawer) this.route('keep'); else if (S.view && Views[S.view]) this.route('keep'); }
};
function missingHtml() {
  return `<div class="card empty-state"><div class="dz-ico">${icon('database')}</div><h3>Run the new database update first</h3>
    <p>The Customers Base needs <b>migrations/SQL_012.sql</b>. Open Supabase → SQL Editor, paste the file and press Run. Nothing existing is changed.</p>
    <button class="btn btn-primary" onclick="location.reload()">${icon('refresh')}Reload</button></div>`;
}

/* ------------------------------ global search ------------------------------ */
const Search = {
  sel: 0, items: [],
  bind() {
    const inp = $('#gsInput'), box = $('#gsResults');
    inp.addEventListener('input', U.debounce(() => this.run(inp.value), 120));
    inp.addEventListener('focus', () => { if (inp.value.trim()) this.run(inp.value); });
    inp.addEventListener('keydown', e => {
      if (box.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.sel = (this.sel + (e.key === 'ArrowDown' ? 1 : -1) + this.items.length) % this.items.length; this.paint(); }
      if (e.key === 'Enter') { e.preventDefault(); const it = this.items[this.sel]; if (it) this.go(it, e.ctrlKey || e.metaKey); }
      if (e.key === 'Escape') { box.hidden = true; inp.blur(); }
    });
    document.addEventListener('click', e => { if (!e.target.closest('#globalSearch')) box.hidden = true; });
    box.addEventListener('mousedown', e => { const it = e.target.closest('[data-i]'); if (it) { e.preventDefault(); this.go(this.items[+it.dataset.i], e.ctrlKey || e.metaKey); } });
  },
  find(q, limit = 8) {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) return { customers: [], drivers: [], companies: [] };
    const terms = q.split(/\s+/).filter(Boolean);
    const qd = q.replace(/\D/g, '').replace(/^0+/, '');
    const hit = c => terms.every(t => c.search.includes(t)) || (qd.length >= 5 && c.search.replace(/\s/g, '').includes(qd));
    const score = c => (c.name.toLowerCase().startsWith(q) ? 0 : c.name.toLowerCase().includes(q) ? 1 : 2);
    const list = S.rows.filter(hit).sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
    const companies = S.companies.filter(co => [co.name, co.trn, co.trade_licence, co.email, co.mobile].filter(Boolean).join(' ').toLowerCase().includes(q));
    return { customers: list.filter(c => !c.driver_of).slice(0, limit), drivers: list.filter(c => c.driver_of).slice(0, limit), companies: companies.slice(0, 5), total: list.length };
  },
  run(q) {
    const box = $('#gsResults');
    const r = this.find(q);
    this.items = [...r.customers.map(c => ({ k: 'c', c })), ...r.drivers.map(c => ({ k: 'c', c })), ...r.companies.map(co => ({ k: 'co', co }))];
    this.sel = 0;
    if (String(q).trim().length < 2) { box.hidden = true; return; }
    if (!this.items.length) { box.innerHTML = PCRAed.mark(`<div class="gs-empty">${icon('search')}No customer, driver or company matches “${esc(q)}”</div>`); box.hidden = false; return; }
    let i = 0;
    const item = it => {
      const n = i++;
      if (it.k === 'co') return `<div class="gs-item" data-i="${n}"><span class="cu-av t-violet">${icon('building')}</span><div class="grow"><b>${esc(it.co.name)}</b><small>Company · ${U.plural(it.co.members || 0, 'customer')}${it.co.trn ? ' · TRN ' + esc(it.co.trn) : ''}</small></div></div>`;
      const c = it.c;
      return `<div class="gs-item" data-i="${n}">${avatar(c)}<div class="grow"><b>${esc(c.name)}</b><small>${[c.driver_of ? 'Driver of ' + esc(c.mainName) : catOf(c).short, c.mobile ? phoneText(c.mobile) : '', c.eid_no || c.passport_no || '', c.companyNames.length ? esc(c.companyNames.join(', ')) : ''].filter(Boolean).join(' · ')}</small></div>${c.complete ? '' : '<span class="chip sm t-amber">incomplete</span>'}</div>`;
    };
    box.innerHTML = PCRAed.mark(`<div class="gs-scroll">${r.customers.length ? `<div class="gs-group">Customers</div>${r.customers.map(c => item({ k: 'c', c })).join('')}` : ''}
      ${r.drivers.length ? `<div class="gs-group">Additional drivers</div>${r.drivers.map(c => item({ k: 'c', c })).join('')}` : ''}
      ${r.companies.length ? `<div class="gs-group">Companies</div>${r.companies.map(co => item({ k: 'co', co })).join('')}` : ''}</div>
      <div class="gs-foot"><span>${U.int(r.total)} match${r.total === 1 ? '' : 'es'}</span><span><kbd>↑</kbd><kbd>↓</kbd> move · <kbd>Enter</kbd> open · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> new tab</span></div>`);
    box.hidden = false;
    this.paint();
  },
  paint() { $$('#gsResults .gs-item').forEach((el, n) => el.classList.toggle('active', n === this.sel)); },
  go(it, newTab) {
    const href = it.k === 'co' ? '#/company/' + it.co.id : '#/customer/' + it.c.id;
    $('#gsResults').hidden = true; $('#gsInput').value = '';
    if (newTab) window.open(location.pathname + href, '_blank'); else location.hash = href;
  }
};

/* ------------------------------ pickers ------------------------------ */
/** Searchable list popover next to an element (countries, calling codes, customers) */
const Picker = {
  el: null,
  open(anchor, { items, value, placeholder = 'Search…', render, match, onPick, width = 320 }) {
    this.close();
    const el = document.createElement('div');
    el.className = 'cu-pick';
    el.style.width = width + 'px';
    el.innerHTML = PCRAed.mark(`<div class="cu-pick-s">${icon('search')}<input type="search" placeholder="${esc(placeholder)}" autocomplete="off"></div><div class="cu-pick-l" role="listbox"></div>`);
    document.body.appendChild(el);
    const r = anchor.getBoundingClientRect();
    el.style.left = Math.min(window.innerWidth - width - 8, Math.max(8, r.left)) + 'px';
    const below = window.innerHeight - r.bottom;
    if (below < 300 && r.top > below) { el.style.bottom = (window.innerHeight - r.top + 4) + 'px'; } else el.style.top = (r.bottom + 4) + 'px';
    const inp = $('input', el), list = $('.cu-pick-l', el);
    let shown = [], sel = 0;
    const paint = () => {
      const q = inp.value.trim().toLowerCase();
      shown = q ? items.filter(it => match(it, q)) : items;
      sel = Math.max(0, shown.findIndex(it => it.value === value));
      if (q) sel = 0;
      list.innerHTML = PCRAed.mark(shown.slice(0, 300).map((it, i) => `<div class="cu-pick-i ${i === sel ? 'on' : ''} ${it.value === value ? 'cur' : ''}" data-i="${i}" role="option">${render(it)}</div>`).join('') || '<div class="cu-pick-e">No match</div>');
      const on = $('.cu-pick-i.on', list); if (on) on.scrollIntoView({ block: 'nearest' });
    };
    const move = d => { if (!shown.length) return; sel = (sel + d + shown.length) % shown.length; $$('.cu-pick-i', list).forEach((x, i) => x.classList.toggle('on', i === sel)); const on = $('.cu-pick-i.on', list); if (on) on.scrollIntoView({ block: 'nearest' }); };
    inp.addEventListener('input', paint);
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      if (e.key === 'Enter') { e.preventDefault(); if (shown[sel]) { onPick(shown[sel]); this.close(); anchor.focus(); } }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); anchor.focus(); }
      if (e.key === 'Tab') this.close();
    });
    list.addEventListener('mousedown', e => { const it = e.target.closest('[data-i]'); if (it) { e.preventDefault(); onPick(shown[+it.dataset.i]); this.close(); anchor.focus(); } });
    setTimeout(() => { this._out = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) this.close(); }; document.addEventListener('mousedown', this._out, true); });
    this.el = el; paint(); inp.focus();
  },
  close() { if (!this.el) return; this.el.remove(); this.el = null; document.removeEventListener('mousedown', this._out, true); }
};
const COUNTRY_ITEMS = C.list.map(c => ({ value: c.code, c, q: (c.name + ' ' + c.code + ' +' + c.dial).toLowerCase() }));
const countryMatch = (it, q) => it.q.includes(q) || (q.length >= 3 && C.find(q) === it.value);
/** <button> that shows a country and opens the searchable list. Hidden input keeps the ISO code. */
function countryField(name, value, label, opt = {}) {
  return `<label class="field ${opt.cls || ''}"><span>${label}${opt.req ? ' <i class="req">*</i>' : ''}</span>
    <div class="cu-country" data-country="${name}"><input type="hidden" name="${name}" value="${esc(value || '')}">
    <button type="button" class="input cu-country-btn">${value ? `<span class="cu-cc">${esc(value)}</span>${esc(C.name(value))}` : `<span class="muted">${opt.ph || 'Choose a country'}</span>`}${icon('chevron')}</button>
    ${value && !opt.req ? `<button type="button" class="cu-x" data-clear title="Clear">${icon('x')}</button>` : ''}</div>${opt.hint ? `<small>${opt.hint}</small>` : ''}</label>`;
}
function bindCountry(root, onChange) {
  $$('.cu-country', root).forEach(w => {
    const btn = $('.cu-country-btn', w), hid = $('input', w);
    const set = code => {
      hid.value = code || '';
      btn.innerHTML = PCRAed.mark(code ? `<span class="cu-cc">${esc(code)}</span>${esc(C.name(code))}${icon('chevron')}` : `<span class="muted">Choose a country</span>${icon('chevron')}`);
      if (onChange) onChange(w.dataset.country, code);
    };
    btn.addEventListener('click', () => Picker.open(btn, { items: COUNTRY_ITEMS, value: hid.value, placeholder: 'Type a country or code…', match: countryMatch,
      render: it => `<span class="cu-cc">${it.c.code}</span><span class="grow">${esc(it.c.name)}</span><small>+${it.c.dial}</small>`, onPick: it => set(it.value) }));
    btn.addEventListener('keydown', e => { if (/^[a-z]$/i.test(e.key)) { btn.click(); setTimeout(() => { const i = Picker.el && $('input', Picker.el); if (i) { i.value = e.key; i.dispatchEvent(new Event('input')); } }); } });
    const x = $('[data-clear]', w); if (x) x.addEventListener('click', () => { set(''); x.remove(); });
    w._set = set;
  });
}
/** phone input: [country code ▾][number] — paste "+971 50 123 4567" and it splits itself */
function phoneField(name, cc, no, label, opt = {}) {
  const c = C.byDial(cc || '971');
  return `<label class="field ${opt.cls || ''}"><span>${label}${opt.req ? ' <i class="req">*</i>' : ''}</span>
    <div class="cu-phone" data-phone="${name}"><input type="hidden" name="${name}_cc" value="${esc(cc || '971')}">
      <button type="button" class="cu-phone-cc" title="Country code">${c ? `<span class="cu-cc">${c.code}</span>` : ''}+${esc(cc || '971')}${icon('chevron')}</button>
      <input class="input" name="${name}_no" inputmode="tel" autocomplete="off" value="${esc(no || '')}" placeholder="${opt.ph || '50 123 4567'}" ${opt.disabled ? 'disabled' : ''}>
    </div>${opt.hint ? `<small>${opt.hint}</small>` : ''}</label>`;
}
const DIAL_ITEMS = C.list.map(c => ({ value: c.dial + ':' + c.code, c, q: (c.name + ' ' + c.code + ' +' + c.dial + ' ' + c.dial).toLowerCase() }));
function bindPhone(root, onChange) {
  $$('.cu-phone', root).forEach(w => {
    const ccIn = $('input[type=hidden]', w), btn = $('.cu-phone-cc', w), no = $('input.input', w);
    const setCc = (cc, code) => { ccIn.value = cc; const c = code ? C.get(code) : C.byDial(cc); btn.innerHTML = PCRAed.mark(`${c ? `<span class="cu-cc">${c.code}</span>` : ''}+${esc(cc)}${icon('chevron')}`); if (onChange) onChange(); };
    btn.addEventListener('click', () => { if (no.disabled) return; Picker.open(btn, { items: DIAL_ITEMS, value: ccIn.value + ':' + ((C.byDial(ccIn.value) || {}).code || ''), placeholder: 'Country or code…', match: (it, q) => it.q.includes(q.replace(/^\+/, '')) || it.q.includes(q),
      render: it => `<span class="cu-cc">${it.c.code}</span><span class="grow">${esc(it.c.name)}</span><b>+${it.c.dial}</b>`, onPick: it => { setCc(it.c.dial, it.c.code); no.focus(); } }); });
    no.addEventListener('input', () => {
      const v = no.value.trim();
      if (/^(\+|00)/.test(v)) {
        const sp = C.splitDial(v.replace(/^00/, '').replace(/\D/g, ''));
        if (sp) { setCc(sp.cc); no.value = sp.no; }
      }
      if (onChange) onChange();
    });
    w._set = (cc, n) => { setCc(cc || '971'); no.value = n || ''; };
  });
}
/** Emirates ID input: shows 784-XXXX-XXXXXXX-X while typing */
function fmtEidTyping(v) {
  const d = String(v || '').replace(/\D/g, '').slice(0, 15);
  return [d.slice(0, 3), d.slice(3, 7), d.slice(7, 14), d.slice(14, 15)].filter(Boolean).join('-');
}
const eidOk = v => /^784\d{12}$/.test(String(v || '').replace(/\D/g, ''));

/* ------------------------------ forms ------------------------------ */

/* ------------------------------ side panels (v33) ------------------------------
   Two stacked drawers from the right, like the Deposit Waiver contract drawer:
   level "view" shows a customer or company profile over the list (the list stays
   underneath), level "form" opens on top of it for new / edit / add-driver /
   pick forms. Modal.confirm still opens above both. Esc closes the top one.     */
const Side = {
  lv: {},
  el(level) {
    if (this.lv[level]) return this.lv[level];
    const scrim = document.createElement('div'); scrim.className = `scrim cu-scrim cu-scrim-${level}`; scrim.hidden = true;
    const dr = document.createElement('aside'); dr.className = `drawer cu-drawer cu-drawer-${level}`; dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-modal', 'true');
    document.body.append(scrim, dr);
    scrim.addEventListener('mousedown', () => this.close(level));
    this.lv[level] = { scrim, dr, onClose: null };
    return this.lv[level];
  },
  isOpen(level) { const x = this.lv[level]; return !!(x && x.dr.classList.contains('open')); },
  /** same options as Modal.open; returns the drawer element */
  open(level, { title = '', sub = '', body = '', foot = '', size = '', onOpen, onClose, head = '' }) {
    const x = this.el(level);
    x.onClose = onClose || null;
    x.dr.className = `drawer cu-drawer cu-drawer-${level} ${size}`;
    x.dr.innerHTML = PCRAed.mark(`<div class="dr-head cu-dr-head">${head || `<div class="cu-dr-title"><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>`}<button class="icon-btn ghost close" data-side-close title="Close (Esc)">${icon('x')}</button></div>
      <div class="dr-body cu-dr-body">${body}</div>${foot ? `<div class="cu-dr-foot">${foot}</div>` : ''}`);
    x.scrim.hidden = false;
    requestAnimationFrame(() => x.dr.classList.add('open'));
    $$('[data-side-close]', x.dr).forEach(b => b.addEventListener('click', () => this.close(level)));
    $$('[data-close]', x.dr).forEach(b => b.addEventListener('click', () => this.close(level)));
    document.body.classList.add('cu-side-open');
    if (onOpen) onOpen(x.dr);
    if (level === 'form') { const f = x.dr.querySelector('.cu-dr-body input:not([type=hidden]):not([disabled]),.cu-dr-body textarea,.cu-dr-body select'); if (f) setTimeout(() => f.focus(), 120); }
    return x.dr;
  },
  body(level) { return $('.cu-dr-body', this.el(level).dr); },
  title(level, title, sub) { const x = this.lv[level]; if (!x) return; const h = $('.cu-dr-title h3', x.dr), p = $('.cu-dr-title p', x.dr); if (h) h.innerHTML = PCRAed.mark(title); if (p) p.innerHTML = PCRAed.mark(sub || ''); else if (sub) $('.cu-dr-title', x.dr).insertAdjacentHTML('beforeend', PCRAed.mark(`<p>${sub}</p>`)); },
  close(level, silent) {
    const x = this.lv[level];
    if (!x || !x.dr.classList.contains('open')) return;
    x.dr.classList.remove('open'); x.scrim.hidden = true;
    setTimeout(() => { if (!x.dr.classList.contains('open')) x.dr.innerHTML = ''; }, 340);
    if (!this.isOpen('view') && !this.isOpen('form')) document.body.classList.remove('cu-side-open');
    const f = x.onClose; x.onClose = null;
    if (f && !silent) f();
  },
  top() { return this.isOpen('form') ? 'form' : this.isOpen('view') ? 'view' : null; }
};
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !$('#modalWrap').hidden) return;
  const t = Side.top(); if (!t) return;
  if (document.querySelector('.cu-pick') || (e.target.closest && e.target.closest('.dd.open, #globalSearch'))) return;
  e.preventDefault(); Side.close(t);
});

const Form = {
  /** Customer / additional driver form. main = main customer (for a new additional driver). focus = missing keys to highlight. */
  async customer(id, { main = null, focus = null, tab = null, onSaved = null, onCancel = null, preset = null } = {}) {
    let c = {};
    if (id) {
      try { c = (await API.call('cu_get', { p_id: id })).customer; }
      catch (e) { return Toast.err('Could not open the customer', errMsg(e)); }
    }
    if (!id && preset) c = Object.assign({}, preset);     // e.g. the name typed in Reservations
    const isNew = !id, driver = !!(main || c.driver_of);
    if (isNew && !canC('add')) return Toast.warn('No permission', 'You cannot add customers.');
    if (!isNew && !canC('edit')) return Toast.warn('No permission', 'You cannot change customers.');
    const v = k => c[k] == null ? '' : c[k];
    let cat = c.category || c.doc_type || (main ? '' : '') || '';
    const hasRes = !!c.eid_no, hasTour = !!(c.passport_no || c.idl_no);
    const fld = (name, label, opt = {}) => `<label class="field ${opt.cls || ''} ${focus && focus.includes(name) ? 'cu-focus' : ''}"><span>${label}${opt.req ? ' <i class="req">*</i>' : ''}</span>
      <input class="input ${opt.mono ? 'mono' : ''}" name="${name}" type="${opt.type || 'text'}" value="${esc(opt.value != null ? opt.value : v(name))}" ${opt.ph ? `placeholder="${esc(opt.ph)}"` : ''} ${opt.max ? `max="${opt.max}"` : ''} ${opt.attrs || ''}>${opt.hint ? `<small>${opt.hint}</small>` : ''}</label>`;
    const docBox = (key, extraCls = '') => {
      const d = DOCS[key];
      const focusMe = focus && focus.some(k => k.startsWith(key + '_') || (key === 'eid' && k === 'eid_invalid'));
      return `<div class="cu-docbox ${extraCls} ${focusMe ? 'cu-focus' : ''}" data-doc="${key}">
        <div class="cu-doc-h">${icon(d.icon)}<b>${d.label}</b><span class="spacer"></span><span class="cu-doc-st" data-st="${key}">${expiryChip(c[d.expiry])}</span></div>
        <div class="form-grid cu-g4">
          ${d.type ? `<label class="field"><span>Type</span><select class="select" name="${d.type}"><option value="">${key === 'passport' ? 'Ordinary passport' : '—'}</option>${d.types.map(t => `<option ${c[d.type] === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}${c[d.type] && !d.types.includes(c[d.type]) ? `<option selected>${esc(c[d.type])}</option>` : ''}</select></label>` : ''}
          ${key === 'eid' ? fld('eid_no', 'Emirates ID number', { mono: true, ph: '784-XXXX-XXXXXXX-X', value: c.eid_no ? (eidOk(c.eid_no) ? fmtEidTyping(c.eid_no) : c.eid_no) : '', attrs: 'maxlength="18" inputmode="numeric" autocomplete="off"', hint: '<span data-eidmsg>15 digits, always starts with 784</span>', cls: 'cu-span2' })
            : fld(d.no, key === 'dl' ? 'Licence number' : key === 'idl' ? 'Licence / permit number' : 'Number', { mono: true, attrs: 'autocomplete="off"' })}
          ${d.issue ? fld(d.issue, 'Issue date', { type: 'date', max: today() }) : ''}
          ${fld(d.expiry, 'Expiry date', { type: 'date' })}
          ${countryField(d.country, c[d.country] || (isNew && d.defCountry) || '', 'Issuing country')}
        </div></div>`;
    };
    const body = `<div class="cu-form" id="cuForm">
      ${driver ? `<div class="notice">${icon('steering')}<span>${isNew ? 'New additional driver' : 'Additional driver'} of <b>${esc((main || {}).name || (S.byId.get(c.driver_of) || {}).name || '')}</b> — own profile and documents, same rules as a customer.</span></div>` : ''}
      <div class="cu-tabs" role="tablist"><button type="button" class="on" data-tab="general">${icon('user')}General</button><button type="button" data-tab="documents">${icon('idcard')}Documents</button><button type="button" data-tab="notes">${icon('note')}Notes</button>
        <span class="spacer"></span><span class="cu-live" id="cuLive"></span></div>
      <div class="cu-pane on" data-pane="general">
        <div class="form-grid cu-g2">
          ${fld('name', driver ? 'Full name' : 'Customer name', { req: true, cls: 'cu-span2', attrs: 'autocomplete="off" maxlength="160"' })}
          <div class="field cu-span2"><span>Customer category</span>
            <div class="cu-seg" id="cuCat">
              <button type="button" data-cat="resident" class="${cat === 'resident' ? 'on' : ''}">${icon('idcard')}<b>UAE Resident</b><small>Emirates ID + UAE driving licence (required)</small></button>
              <button type="button" data-cat="tourist" class="${cat === 'tourist' ? 'on' : ''}">${icon('globe')}<b>Tourist</b><small>Passport + UAE, foreign or international licence</small></button>
            </div><small id="cuCatHint">${c.category_verified ? 'Worked out from the documents.' : 'Choose one — the documents decide in the end (Emirates ID → resident, who needs a UAE driving licence; no Emirates ID → tourist with passport + a UAE, foreign or international licence).'}</small></div>
          ${fld('email', 'Email address', { type: 'email', ph: 'name@example.com', attrs: 'autocomplete="off"' })}
          ${fld('dob', 'Date of birth', { type: 'date', max: today() })}
          <div class="field ${focus && focus.includes('gender') ? 'cu-focus' : ''}"><span>Gender <i class="req">*</i></span><input type="hidden" name="gender" value="${esc(c.gender || '')}">
            <div class="cu-gseg" id="cuGender">${Object.entries(GENDER).map(([k, l]) => `<button type="button" data-g="${k}" class="${c.gender === k ? 'on' : ''}">${l}</button>`).join('')}</div>${c.gender ? '' : '<small class="cu-gmiss">Not set yet — choose one (printed on the rental agreement).</small>'}</div>
          ${phoneField('mobile', c.mobile_cc || '971', c.mobile_no, 'Mobile number', { req: true })}
          <div class="field"><span>WhatsApp number</span>
            <label class="check cu-same"><input type="checkbox" name="whatsapp_same" ${c.whatsapp_same === false ? '' : 'checked'}><span></span>Same as mobile</label>
            <div id="cuWa" ${c.whatsapp_same === false ? '' : 'hidden'}>${phoneField('whatsapp', c.whatsapp_cc || c.mobile_cc || '971', c.whatsapp_no, '', {}).replace('<label class="field ">', '<div>').replace(/<\/label>$/, '</div>')}</div></div>
          ${countryField('nationality', c.nationality, 'Nationality', { req: true })}
          ${countryField('residence_country', c.residence_country, 'Country of residence')}
          ${fld('address', 'Residence address', { cls: 'cu-span2', ph: 'Building, street, area, city' })}
          ${!driver ? fld('caryaati_id', 'Caryaati customer no.', { type: 'number', ph: 'optional', hint: 'Links the profile to Caryaati / Deposit Waiver records' }) : ''}
        </div>
      </div>
      <div class="cu-pane" data-pane="documents">
        ${!isNew && /^ask/.test(c.licence_check || '') && (c.dl_no || c.idl_no) ? `<div class="notice amber cu-licask ${focus && focus.includes('licence_country') ? 'cu-focus' : ''}">${icon('steering')}<div class="grow">
          <b>Where was the driving licence ${esc(c.dl_no || c.idl_no)} issued?</b><small>${esc(String(c.licence_check).replace(/^ask:\s*/, ''))}. It is filed now as ${c.dl_no ? 'a UAE driving licence' : 'a home-country licence'}.</small>
          <div class="cu-licbtns"><button type="button" class="btn btn-sm" data-licans="uae">${icon('idcard')}Issued in the UAE</button>
            <span class="cu-licother"><button type="button" class="btn btn-sm" data-licans="other">${icon('globe')}Issued in another country</button>
            <select class="select sm" data-liccty>${(C.list || []).map(x => `<option value="${x.code}" ${(c.idl_country || c.nationality) === x.code ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></span></div></div></div>` : ''}
        <div class="cu-docs" data-for="resident" ${cat === 'tourist' ? 'hidden' : ''}>${docBox('eid')}${docBox('dl')}</div>
        <div class="cu-docs" data-for="tourist" ${cat === 'tourist' ? '' : 'hidden'}>${docBox('passport')}<p class="muted small cu-lic-note">Driving licence: a <b>UAE driving licence</b> or a <b>foreign / international licence</b> — one of them is enough.</p>${docBox('dl')}${docBox('idl')}</div>
        <p class="cu-nocat muted small" ${cat ? 'hidden' : ''}>Choose the customer category on the General tab to see the right documents.</p>
        <details class="cu-more" ${(cat === 'resident' && hasTour) || (cat === 'tourist' && hasRes) || c.id2_no ? 'open' : ''}><summary>Other documents on file <small class="muted">(${cat === 'tourist' ? 'Emirates ID' : 'passport / international licence'}, other ID)</small></summary>
          <div class="cu-docs" data-for="resident" data-other ${cat === 'tourist' ? '' : 'hidden'}>${docBox('eid')}<p class="muted small">Adding an Emirates ID makes this customer a UAE resident — a UAE driving licence is then required.</p></div>
          <div class="cu-docs" data-for="tourist" data-other ${cat === 'tourist' ? 'hidden' : ''}>${docBox('passport')}${docBox('idl')}</div>
          ${docBox('id2')}
        </details>
      </div>
      <div class="cu-pane" data-pane="notes"><label class="field"><span>Notes</span><textarea class="input" name="notes" rows="6" maxlength="4000" placeholder="Anything worth knowing about this customer">${esc(v('notes'))}</textarea></label>
        ${c.mobile_raw ? `<div class="notice amber mt">${icon('alert')}<span>Mobile as imported: <b class="mono">${esc(c.mobile_raw)}</b> — it could not be read as a phone number. Enter the correct number on the General tab.</span></div>` : ''}</div>
    </div>`;
    Side.open('form', {
      title: isNew ? (driver ? 'Add additional driver' : 'New customer') : `Edit ${driver ? 'driver' : 'customer'} · ${esc(c.name)}`,
      sub: isNew ? 'Name, mobile and nationality are needed; documents can be completed later.' : `Last updated ${esc(ago(c.updated_at))}${c.updated_by ? ' by ' + esc(c.updated_by) : ''}`,
      size: 'cu-side-wide', body,
      foot: `<span class="muted small" id="cuFootNote"></span><span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="cuSave">${icon('check')}${isNew ? (driver ? 'Add driver' : 'Create customer') : 'Save changes'}</button>`,
      onClose: onCancel || undefined,
      onOpen: m => {
        this.bindCustomer(m, c, { isNew, main, focus, tab, cat, onSaved });
        // v111: the licence question (import could not tell UAE / another country) → answered here, the form opens again
        $$('[data-licans]', m).forEach(b => b.addEventListener('click', async () => {
          b.disabled = true;
          try {
            const sel = $('[data-liccty]', m);
            const out = await API.call('cu_licence_answer', { p_id: c.id, p_where: b.dataset.licans, p_country: sel ? sel.value : null });
            Toast.ok('Driving licence confirmed', b.dataset.licans === 'uae' ? 'Issued in the UAE' : `Issued in ${C.name(out.idl_country) || 'another country'}`);
            if (Data.upsert) Data.upsert(out);
            Modal.close(); this.customer(c.id, { main, focus: (focus || []).filter(k => k !== 'licence_country'), tab: 'documents', onSaved, onCancel });
          } catch (e) { b.disabled = false; Toast.err('Could not save', errMsg(e)); }
        }));
      }
    });
  },
  bindCustomer(m, c, { isNew, main, focus, tab, cat, onSaved }) {
    const form = $('#cuForm', m);
    const tabTo = t => { $$('.cu-tabs [data-tab]', m).forEach(b => b.classList.toggle('on', b.dataset.tab === t)); $$('.cu-pane', m).forEach(p => p.classList.toggle('on', p.dataset.pane === t)); };
    $$('.cu-tabs [data-tab]', m).forEach(b => b.addEventListener('click', () => tabTo(b.dataset.tab)));
    // the documents of one kind exist twice (main + "other documents"): keep only the visible set enabled
    const syncDocs = () => {
      $$('.cu-docs', m).forEach(d => {
        const isOther = d.hasAttribute('data-other');
        const show = cat ? (isOther ? d.dataset.for !== cat : d.dataset.for === cat) : (isOther ? d.dataset.for === 'tourist' : d.dataset.for === 'resident');
        d.hidden = !show;
        $$('input,select,button', d).forEach(x => { x.disabled = !show; });
      });
      $('.cu-nocat', m).hidden = !!cat;
    };
    $$('#cuGender [data-g]', m).forEach(b => b.addEventListener('click', () => {
      $('[name=gender]', m).value = b.dataset.g; $$('#cuGender [data-g]', m).forEach(x => x.classList.toggle('on', x === b));
      const h = $('.cu-gmiss', m); if (h) h.remove(); live();
    }));
    $$('#cuCat [data-cat]', m).forEach(b => b.addEventListener('click', () => {
      cat = b.dataset.cat;
      $$('#cuCat [data-cat]', m).forEach(x => x.classList.toggle('on', x === b));
      syncDocs(); live();
    }));
    bindCountry(m, (name, code) => {
      if (name === 'nationality' && code) { // passport country follows the nationality when empty
        $$('[data-country="passport_country"]', m).forEach(w => { if (!$('input', w).value && w._set) w._set(code); });
      }
      live();
    });
    bindPhone(m, () => live());
    const same = $('[name=whatsapp_same]', m);
    same.addEventListener('change', () => { $('#cuWa', m).hidden = same.checked; live(); });
    // Emirates ID mask + check
    $$('[name=eid_no]', m).forEach(inp => {
      const msg = () => { const w = inp.closest('.field'); const s = $('[data-eidmsg]', w); const d = inp.value.replace(/\D/g, '');
        const bad = d && !eidOk(d); w.classList.toggle('cu-bad', !!bad);
        if (s) s.textContent = !d ? '15 digits, always starts with 784' : !d.startsWith('784') ? 'Must start with 784' : d.length < 15 ? `${d.length} of 15 digits` : bad ? 'Not valid' : '✓ Valid Emirates ID'; };
      inp.addEventListener('input', () => { const pos = inp.selectionStart, before = inp.value.length; inp.value = fmtEidTyping(inp.value); const p2 = pos + (inp.value.length - before); try { inp.setSelectionRange(p2, p2); } catch (e) { /* */ } msg(); live(); });
      msg();
    });
    // expiry chips update live
    $$('[name$="_expiry"]', m).forEach(inp => inp.addEventListener('change', () => {
      const key = Object.keys(DOCS).find(k => DOCS[k].expiry === inp.name);
      $$(`[data-st="${key}"]`, m).forEach(s => { s.innerHTML = PCRAed.mark(expiryChip(inp.value)); });
      live();
    }));
    $$('input,select,textarea', form).forEach(x => x.addEventListener('input', U.debounce(live, 150)));
    function collect() {
      const d = {};
      $$('input[name],select[name],textarea[name]', form).forEach(x => {
        if (x.disabled && !x.closest('.cu-phone')) return;
        if (x.type === 'checkbox') d[x.name] = x.checked;
        else if (x.name === 'eid_no') d.eid_no = x.value.trim();
        else d[x.name] = x.value.trim();
      });
      ['mobile_no', 'whatsapp_no'].forEach(k => { if (d[k] != null) d[k] = d[k].replace(/\D/g, ''); });
      if (d.whatsapp_same) { delete d.whatsapp_cc; delete d.whatsapp_no; }
      d.doc_type = cat || '';
      if (d.caryaati_id === '') d.caryaati_id = null;
      return d;
    }
    // live completeness, same rules as the database
    function live() {
      const d = collect();
      const miss = [];
      if (!d.name) miss.push('name');
      if (!d.mobile_no || (d.mobile_cc + d.mobile_no).length < 8) miss.push('mobile');
      if (!d.nationality) miss.push('nationality');
      const dr = docRules(d, cat), k = dr.k; miss.push(...dr.miss);
      const t = k ? 7 : 4, pct = Math.round((1 - miss.length / t) * 100);
      $('#cuLive', m).innerHTML = PCRAed.mark(miss.length ? `<span class="chip sm t-amber" title="${esc(miss.map(x => MISSING[x][0]).join(', '))}">${pct}% · ${miss.length} missing</span>` : '<span class="chip sm t-green">Profile complete</span>');
      $('#cuFootNote', m).textContent = miss.length ? 'Missing: ' + miss.map(x => MISSING[x][0]).join(', ') + ' — you can still save.' : '';
      if (k && k !== cat && (d.eid_no || d.dl_no || d.passport_no || d.idl_no)) $('#cuCatHint', m).textContent = `The documents make this customer a ${CAT[k].label}.`;
    }
    syncDocs(); live();
    if (tab) tabTo(tab);
    else if (focus && focus.length) { const t = (MISSING[focus[0]] || [])[1] || 'general'; tabTo(t); }
    if (focus && focus.length) setTimeout(() => { const f = $('.cu-pane.on .cu-focus input:not([type=hidden]):not([disabled]), .cu-pane.on .cu-focus button.cu-country-btn', m); if (f) f.focus(); }, 80);
    // v81: the button turns into a spinner while it works (and cannot be clicked twice)
    const saveHtml = $('#cuSave', m).innerHTML;
    const busy = (on, txt = 'Saving…') => { const b = $('#cuSave', m); if (!b) return; b.disabled = on; b.classList.toggle('cu-busy', on); b.innerHTML = PCRAed.mark(on ? `<span class="cu-spin"></span>${txt}` : saveHtml); };
    const save = async () => {
      if ($('#cuSave', m) && $('#cuSave', m).classList.contains('cu-busy')) return;
      const d = collect();
      if (!d.name) { tabTo('general'); $('[name=name]', m).focus(); return Toast.warn('Customer name is required'); }
      if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) { tabTo('general'); $('[name=email]', m).focus(); return Toast.warn('The email address is not valid'); }
      if (d.eid_no && !eidOk(d.eid_no) && d.eid_no !== (c.eid_no || '')) { tabTo('documents'); return Toast.warn('Emirates ID must be 15 digits starting with 784', 'Format: 784-XXXX-XXXXXXX-X'); }
      if (d.mobile_no && (d.mobile_no.length < 5 || d.mobile_no.length > 14)) { tabTo('general'); return Toast.warn('The mobile number does not look right'); }
      if (!(main || c.driver_of) && !d.gender) { tabTo('general'); const g = $('#cuGender', m); if (g) g.classList.add('cu-gneed'); return Toast.warn('Choose the gender (Male / Female)', 'It is printed on the rental agreement.'); }
      for (const k of ['eid', 'dl', 'passport', 'idl']) {
        const D = DOCS[k];
        if (d[D.issue] && d[D.expiry] && d[D.expiry] < d[D.issue]) { tabTo('documents'); return Toast.warn(`${D.label}: expiry date is before the issue date`); }
        if (d[D.issue] && d[D.issue] > today()) { tabTo('documents'); return Toast.warn(`${D.label}: issue date is in the future`); }
      }
      // only send what changed (edit) — the database keeps a history of it
      let patch = d;
      if (!isNew) {
        patch = {};
        Object.keys(d).forEach(k => { const a = c[k] == null ? '' : String(c[k]), b = d[k] == null ? '' : String(d[k]); if (k === 'eid_no' ? a.replace(/\D/g, '') !== b.replace(/\D/g, '') || (!eidOk(b) && a !== b) : a !== b) patch[k] = d[k]; });
        if (d.whatsapp_same === false) { patch.whatsapp_cc = d.whatsapp_cc; patch.whatsapp_no = d.whatsapp_no; }
        if (!Object.keys(patch).length) { Side.close('form'); return Toast.info ? Toast.info('No changes') : Toast.ok('No changes'); }
      }
      // a new profile: is this person already in the Customers Base? (same passport, licence, e-mail, or mobile + first name)
      if (isNew) {
        let dups = [];
        busy(true, 'Checking…');
        try { dups = await API.call('cu_dup_check', { p_data: d }); } catch (e) { dups = []; }
        busy(false);
        if (dups.length) {
          const x = dups[0];
          const useOld = await Modal.confirm('Already in the Customers Base?', `${dups.map(z => `<b>${esc(z.name)}</b>${z.driver_of ? ' (additional driver)' : ''} — ${esc(z.why)}`).join('<br>')}<br><br>Use the existing profile instead of creating a second one?`, 'Use the existing profile');
          if (useOld) {
            Side.close('form', !!onSaved);
            if (onSaved) { const full = (await API.call('cu_get', { p_id: x.id })).customer; Toast.ok('Existing customer used', full.name); return onSaved(full); }
            location.hash = '#/customer/' + x.id; return;
          }
          if (!(await Modal.confirm('Create a new profile anyway?', 'Only when it is really a different person (e.g. two family members sharing one mobile).', 'Create new profile'))) return;
        }
      }
      busy(true);
      try {
        const r = await API.call('cu_save', { p_id: isNew ? null : c.id, p_data: patch, p_driver_of: main ? main.id : null });
        Data.upsert(r);
        Side.close('form', !!onSaved);
        if (onSaved) {             // opened from another section (Reservations): it continues there
          Toast.ok(isNew ? (main ? 'Additional driver added' : 'Customer created in the Customers Base') : 'Customer saved in the Customers Base', r.complete ? `${r.name} · profile complete` : `${r.name} · ${r.missing.length} item${r.missing.length === 1 ? '' : 's'} still missing`);
          return onSaved(r);
        }
        Toast.ok(isNew ? (main ? 'Additional driver added' : 'Customer created') : 'Saved', r.complete ? `${r.name} · profile complete` : `${r.name} · ${r.missing.length} item${r.missing.length === 1 ? '' : 's'} still missing`);
        if (isNew && !main) location.hash = '#/customer/' + r.id;
        else App.refreshView();
      } catch (e) { busy(false); Toast.err('Not saved', errMsg(e)); }
    };
    $('#cuSave', m).addEventListener('click', () => save().catch(e => { busy(false); Toast.err('Not saved', errMsg(e)); }));
    m.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
  },

  company(id, { onSaved = null, onCancel = null, preset = null } = {}) {
    const co = id ? S.compById.get(id) || (S.company && S.company.company) || preset || {} : (preset || {});
    if (!id && !canCo('add')) return;
    const full = S.company && S.company.company && S.company.company.id === id ? S.company.company : co;
    const v = k => full[k] == null ? '' : full[k];
    const mobileCc = full.mobile_cc || (full.mobile ? (C.splitDial(full.mobile) || {}).cc : '') || '971';
    const mobileNo = full.mobile_no || (full.mobile ? (C.splitDial(full.mobile) || {}).no : '') || '';
    Side.open('form', {
      title: id ? `Edit company · ${esc(full.name)}` : 'New company', sub: 'Only the company name is required.', size: 'cu-side-mid', onClose: onCancel || undefined,
      body: `<div class="form-grid cu-g2" id="coForm">
        <label class="field cu-span2"><span>Company name <i class="req">*</i></span><input class="input" name="name" value="${esc(v('name'))}" maxlength="200" autocomplete="off"></label>
        <label class="field"><span>Company TRN</span><input class="input mono" name="trn" value="${esc(v('trn'))}" maxlength="20" inputmode="numeric" placeholder="15 digits"></label>
        <label class="field"><span>Trade licence number</span><input class="input mono" name="trade_licence" value="${esc(v('trade_licence'))}" maxlength="40"></label>
        <label class="field"><span>Email address</span><input class="input" type="email" name="email" value="${esc(v('email'))}" placeholder="accounts@company.ae"></label>
        ${phoneField('mobile', mobileCc, mobileNo, 'Mobile number')}
        <label class="field cu-span2"><span>Company address</span><input class="input" name="address" value="${esc(v('address'))}" placeholder="Office, building, street, area, city"></label>
        <label class="field cu-span2"><span>Notes</span><textarea class="input" name="notes" rows="3">${esc(v('notes'))}</textarea></label></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="coSave">${icon('check')}${id ? 'Save changes' : 'Create company'}</button>`,
      onOpen: m => {
        bindPhone(m);
        $('#coSave', m).addEventListener('click', async () => {
          const d = {}; $$('#coForm [name]', m).forEach(x => { d[x.name] = x.value.trim(); });
          d.mobile_no = (d.mobile_no || '').replace(/\D/g, '');
          if (!d.name) return Toast.warn('Company name is required');
          if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return Toast.warn('The email address is not valid');
          if (d.trn && !/^\d{15}$/.test(d.trn.replace(/\s/g, '')) && !(await Modal.confirm('TRN is not 15 digits', 'A UAE TRN has 15 digits. Save it anyway?', 'Save anyway'))) return;
          try {
            const r = await API.call('cu_save_company', { p_id: id || null, p_data: d });
            if (onSaved) { Side.close('form', true); Toast.ok(id ? 'Company saved' : 'Company created in the Customers Base', r.name); return onSaved(r); }
            await Data.load(); Side.close('form');
            Toast.ok(id ? 'Company saved' : 'Company created', r.name);
            if (!id) location.hash = '#/company/' + r.id; else App.refreshView();
          } catch (e) { Toast.err('Not saved', errMsg(e)); }
        });
      }
    });
  },

  /** choose customers (multi) — used to assign customers to a company */
  pickCustomers({ title, sub, exclude = new Set(), okLabel = 'Assign', onOk, withRole = false }) {
    let q = '', chosen = new Set();
    Side.open('form', {
      title, sub, size: 'cu-side-mid',
      body: `<div class="cu-pk"><div class="dt-search cu-pk-s">${icon('search')}<input type="search" id="pkQ" placeholder="Name, mobile, email, Emirates ID, passport…" autocomplete="off"></div>
        <div class="cu-pk-list" id="pkList"></div>${withRole ? `<label class="field mt-sm"><span>Role in the company (optional)</span><input class="input" id="pkRole" placeholder="e.g. Employee, Director, Driver" maxlength="60"></label>` : ''}</div>`,
      foot: `<span class="muted small" id="pkN">Nothing selected</span><span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="pkOk" disabled>${icon('check')}${okLabel}</button>`,
      onOpen: m => {
        const paint = () => {
          const r = q.length >= 2 ? Search.find(q, 60) : { customers: Data.mains().filter(c => !exclude.has(c.id)).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 40), drivers: [] };
          const list = [...r.customers, ...r.drivers].filter(c => !exclude.has(c.id));
          $('#pkList', m).innerHTML = PCRAed.mark(list.length ? list.map(c => `<label class="cu-pk-i ${chosen.has(c.id) ? 'on' : ''}"><span class="check"><input type="checkbox" data-id="${c.id}" ${chosen.has(c.id) ? 'checked' : ''}><span></span></span>${avatar(c)}
            <span class="grow"><b>${esc(c.name)}</b><small>${[c.driver_of ? 'Driver of ' + esc(c.mainName) : catOf(c).short, c.mobile ? phoneText(c.mobile) : '', c.eid_no || c.passport_no || '', c.companyNames.join(', ')].filter(Boolean).join(' · ')}</small></span></label>`).join('')
            : `<div class="muted small cu-pk-e">${q.length >= 2 ? 'No customer matches.' : 'Type to search the whole Customers Base.'}</div>`);
          $('#pkN', m).textContent = chosen.size ? `${chosen.size} selected` : 'Nothing selected';
          $('#pkOk', m).disabled = !chosen.size;
        };
        $('#pkQ', m).addEventListener('input', U.debounce(e => { q = e.target.value.trim(); paint(); }, 120));
        $('#pkList', m).addEventListener('change', e => { const cb = e.target.closest('[data-id]'); if (!cb) return; const id = +cb.dataset.id; cb.checked ? chosen.add(id) : chosen.delete(id); cb.closest('.cu-pk-i').classList.toggle('on', cb.checked); $('#pkN', m).textContent = chosen.size ? `${chosen.size} selected` : 'Nothing selected'; $('#pkOk', m).disabled = !chosen.size; });
        $('#pkOk', m).addEventListener('click', async () => { const role = withRole ? $('#pkRole', m).value.trim() : null; const ok = await onOk([...chosen], role); if (ok !== false) Side.close('form'); });
        paint();
      }
    });
  },
  /** choose one company */
  pickCompany({ title, sub, exclude = new Set(), okLabel = 'Choose', onOk }) {
    const list = S.companies.filter(co => !exclude.has(co.id));
    if (!list.length) return Toast.warn('No other company', canCo('add') ? 'Create the company first.' : 'Ask someone to create the company first.');
    Side.open('form', {
      title, sub, size: 'cu-side-narrow',
      body: `<div class="dt-search cu-pk-s">${icon('search')}<input type="search" id="pcQ" placeholder="Search companies…" autocomplete="off"></div><div class="cu-pk-list" id="pcList" style="max-height:320px"></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="pcOk" disabled>${okLabel}</button>`,
      onOpen: m => {
        let sel = null;
        const paint = q => { $('#pcList', m).innerHTML = PCRAed.mark(list.filter(co => !q || co.name.toLowerCase().includes(q)).map(co => `<label class="cu-pk-i ${sel === co.id ? 'on' : ''}"><input type="radio" name="pc" value="${co.id}" ${sel === co.id ? 'checked' : ''} hidden><span class="cu-av t-violet">${icon('building')}</span><span class="grow"><b>${esc(co.name)}</b><small>${U.plural(co.members || 0, 'customer')}${co.trn ? ' · TRN ' + esc(co.trn) : ''}</small></span></label>`).join('') || '<div class="muted small cu-pk-e">No company matches.</div>'); };
        $('#pcQ', m).addEventListener('input', e => paint(e.target.value.trim().toLowerCase()));
        $('#pcList', m).addEventListener('change', e => { sel = +e.target.value; $$('.cu-pk-i', m).forEach(x => x.classList.toggle('on', +$('input', x).value === sel)); $('#pcOk', m).disabled = false; });
        $('#pcOk', m).addEventListener('click', async () => { const ok = await onOk(sel); if (ok !== false) Side.close('form'); });
        paint('');
      }
    });
  }
};

/* ------------------------------ list columns ------------------------------ */
const Cols = {
  customer: { key: 'name', label: 'Customer', html: c => `<div class="cu-name">${avatar(c)}<span><b>${esc(c.name)}</b><small>${c.driver_of ? `Driver of ${esc(c.mainName)}` : c.caryaati_id ? `Caryaati #${esc(c.caryaati_id)}` : c.source === 'import' ? 'Imported' : 'Added here'}${c.drivers ? ` · ${U.plural(c.drivers, 'driver')}` : ''}</small></span></div>`, get: c => c.name },
  category: { key: 'category', label: 'Category', html: c => catChip(c, true), get: c => catOf(c).label },
  mobile: { key: 'mobile', label: 'Mobile', html: c => c.mobile ? `<span class="nowrap mono cu-ph">${esc(phoneText(c.mobile))}</span>${c.whatsapp && c.whatsapp !== c.mobile ? `<span class="cell-sub">WA ${esc(phoneText(c.whatsapp))}</span>` : ''}` : '<span class="muted">—</span>', get: c => c.mobile ? phoneText(c.mobile) : '' },
  email: { key: 'email', label: 'Email', html: c => c.email ? `<span class="cu-trunc">${esc(c.email)}</span>` : '<span class="muted">—</span>' },
  nationality: { key: 'nationality', label: 'Nationality', html: c => countryCell(c.nationality), get: c => C.name(c.nationality) },
  gender: { key: 'gender', label: 'Gender', html: c => c.gender ? `<span class="cu-gender ${c.gender}">${GENDER[c.gender]}</span>` : '<span class="chip sm t-amber plain">not set</span>', get: c => GENDER[c.gender] || '' },
  idDoc: { key: 'iddoc', label: 'ID document', html: c => {
    const no = c.eid_no || c.passport_no || c.id2_no, exp = c.eid_no ? c.eid_expiry : c.passport_no ? c.passport_expiry : null;
    return no ? `<span class="mono small">${esc(no)}</span><span class="cell-sub">${c.eid_no ? 'Emirates ID' : c.passport_no ? 'Passport' : esc(c.id2_type || 'Other ID')} ${expiryChip(exp, true)}</span>` : '<span class="muted">—</span>';
  }, get: c => c.eid_no || c.passport_no || c.id2_no || '' },
  licence: { key: 'licence', label: 'Driving licence', html: c => {
    const no = c.dl_no || c.idl_no, exp = c.dl_no ? c.dl_expiry : c.idl_expiry;
    return no ? `<span class="mono small">${esc(no)}</span><span class="cell-sub">${c.dl_no ? 'UAE' : 'International'} ${expiryChip(exp, true)}</span>` : '<span class="muted">—</span>';
  }, get: c => c.dl_no || c.idl_no || '' },
  companies: { key: 'companies', label: 'Companies', html: c => c.companyNames.length ? c.companyNames.slice(0, 2).map(n => `<span class="chip sm plain t-violet">${esc(n)}</span>`).join(' ') + (c.companyNames.length > 2 ? ` <small class="muted">+${c.companyNames.length - 2}</small>` : '') : '<span class="muted">—</span>', get: c => c.companyNames.join(', '), sortGet: c => c.companyNames[0] || '' },
  profile: { key: 'complete', label: 'Profile', html: c => profileChip(c), get: c => c.complete ? 'Complete' : 'Missing: ' + missingList(c).join(', '), sortGet: c => (c.missing || []).length },
  docs: { key: 'docState', label: 'Documents', html: c => c.docState === 'expired' ? `<span class="chip sm t-rose" title="${esc(c.expired.join(', '))}">${c.expired.length} expired</span>` : c.docState === 'soon' ? `<span class="chip sm t-amber" title="${esc(c.expiring.join(', '))}">Expiring</span>` : c.docState === 'ok' ? '<span class="chip sm plain t-green">Valid</span>' : '<span class="muted">—</span>', get: c => c.docState },
  // v48: active rental (open PRS rental or open Caryaati contract from the Rental check import)
  rental: { key: 'rental', label: 'Rental', get: c => { const r = rentalOf(c); return r ? (r.active ? 'Active · ' + (r.ref || '') : r.n ? 'Last ' + String(r.last || '').slice(0, 10) : '') : ''; }, sortGet: c => { const r = rentalOf(c); return r ? (r.active ? 2e13 : 0) + (r.last ? new Date(r.last).getTime() : 0) : -1; },
    html: c => { const r = rentalOf(c); if (!r) return '<span class="muted">—</span>';
      if (r.active) return `<span class="chip sm t-green">Active</span><span class="cell-sub mono">${esc(String(r.ref || '').replace('Caryaati #', 'Caryaati '))}${r.until ? ' · to ' + U.fmtDate(String(r.until).slice(0, 10)) : ''}</span>`;
      return r.n ? `<span class="muted small">${U.plural(r.n, 'rental')}</span><span class="cell-sub">last ${esc(ago(r.last))}</span>` : '<span class="muted">—</span>'; } },
  updated: { key: 'updated_at', label: 'Updated', type: 'date', html: c => `<span class="muted small nowrap" title="${esc(U.fmtTS(c.updated_at))}">${esc(ago(c.updated_at))}</span>`, sortGet: c => c.updated_at || '' },
  // hidden, for exports
  x: [
    { key: 'caryaati_id', label: 'Caryaati no.', hidden: true }, { key: 'eid_no', label: 'Emirates ID', hidden: true }, { key: 'eid_expiry', label: 'Emirates ID expiry', type: 'date', hidden: true },
    { key: 'dl_no', label: 'UAE licence', hidden: true }, { key: 'dl_expiry', label: 'UAE licence expiry', type: 'date', hidden: true },
    { key: 'passport_no', label: 'Passport', hidden: true }, { key: 'passport_expiry', label: 'Passport expiry', type: 'date', hidden: true },
    { key: 'idl_no', label: 'International licence', hidden: true }, { key: 'idl_expiry', label: 'International licence expiry', type: 'date', hidden: true },
    { key: 'residence', label: 'Country of residence', hidden: true, get: c => C.name(c.residence) }, { key: 'dob', label: 'Date of birth', type: 'date', hidden: true }
  ]
};
const exportOk = () => canC('export');
const rentalOf = c => { const m = global.CuOutreach && global.CuOutreach.stats(); return m ? (m.get(c.id) || { active: false, n: 0 }) : null; };
const RENTAL_F = { active: ['Active rental (any)', r => r.active], caryaati: ['Active in Caryaati', r => r.active && r.src === 'caryaati'], prs: ['Active in PRS', r => r.active && r.src === 'prs'],
  none: ['No active rental', r => !r.active], past: ['Rented before, not now', r => !r.active && r.n > 0], never: ['No rental on record', r => !r.n] };
const openRow = c => { location.hash = '#/customer/' + c.id; };
function kpi(tone, ic, label, value, sub, href) {
  return `<a class="card kpi click ${tone} cu-kpi" href="${href}"><div class="kpi-top"><span class="kpi-ico">${icon(ic)}</span><span class="kpi-label">${label}</span></div>
    <div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></a>`;
}
const pctOf = (n, t) => t ? Math.round(n / t * 100) : 0;

/* ------------------------------ views ------------------------------ */
/* ---------------------------------------------------------------------
   Customer › History (v96): rental contracts, invoices, payments, deposits held (refund) and the customer
   credit / deposit on file — from the Rentals module (ra_customer_history). Refunds and pay-outs open the
   rental in Rentals with the same dialogs used there (nothing is done twice).
   --------------------------------------------------------------------- */
const CuHistory = {
  cache: new Map(),
  async load(box, c, fresh) {
    if (!box) return;
    const hit = this.cache.get(c.id);
    if (!fresh && hit && Date.now() - hit.at < 30000) return this.render(box, c, hit.d);
    box.innerHTML = PCRAed.mark(`<div class="cu-hk">${'<div class="skeleton" style="height:76px"></div>'.repeat(5)}</div><div class="card mt"><div class="card-body">${Skel ? Skel.table(6) : ''}</div></div>`);
    try { const [d, use] = await Promise.all([API.call('ra_customer_history', { p_customer: c.id }), API.call('ra_customer_vehicles', { p_customer: c.id }).catch(() => [])]); d.use = use || []; this.cache.set(c.id, { at: Date.now(), d }); if (box.isConnected) this.render(box, c, d); }
    catch (e) { box.innerHTML = PCRAed.mark(`<div class="card empty-state mt"><h3>History not available</h3><p>${esc(errMsg(e))}</p></div>`); }
  },
  render(box, c, d) {
    const m = v => U.money(Number(v || 0)), dt = v => v ? U.fmtDate(String(v).slice(0, 10)) : '—';
    const R = '../rentals/#/agreements/id/';
    const agr = d.agreements || [], inv = (d.invoices || []).filter(i => i.status !== 'deleted'), pays = d.payments || [], deps = d.deposits || [], cr = d.credit || {};
    const live = agr.filter(a => a.status !== 'cancelled');
    const invTot = inv.filter(i => i.status === 'issued').reduce((t, i) => t + Number(i.total), 0);
    const paidTot = pays.filter(p => p.status === 'posted' && p.kind === 'rent').reduce((t, p) => t + Number(p.amount), 0);
    const due = live.reduce((t, a) => t + Math.max(0, Number(a.balance || 0)), 0);
    const held = deps.reduce((t, x) => t + Math.max(0, Number(x.held || 0)), 0);
    const ST = { open: 't-green', closed: 't-slate', cancelled: 't-rose', pending: 't-amber', confirmed: 't-sky', no_show: 't-rose', issued: 't-indigo', void: 't-rose', posted: 't-green', reversed: 't-rose' };
    const chipS = (st, label) => `<span class="chip sm ${ST[st] || 't-slate'}">${esc(label || st)}</span>`;
    const KIND = { rent: 'Payment', deposit: 'Deposit received', deposit_refund: 'Deposit refunded', fine: 'Traffic fine', salik: 'Salik' };
    const METHOD = { cash: 'Cash', card: 'Card', link: 'Payment link', bank: 'Bank transfer', credit: 'Customer credit', other: 'Other' };
    const k = (tone, ic, label, val, sub) => `<div class="card kpi ${tone}"><div class="kpi-top"><span class="kpi-ico">${icon(ic)}</span><span class="kpi-label">${label}</span></div><div class="kpi-value">${val}</div><div class="kpi-sub">${sub}</div></div>`;
    const sec = (id, ic, title, n, body, extra = '') => `<details class="card cu-hsec mt" data-hsec="${id}" ${this.open && this.open[id] === false ? '' : 'open'}><summary><h3>${icon(ic)}${title} <span class="muted">(${n})</span></h3>${extra}</summary><div class="cu-htable">${body}</div></details>`;
    const canPay = d.can && d.can.pay;
    box.innerHTML = PCRAed.mark(`
      <div class="kpis cu-hk">
        ${k('t-sky', 'key', 'Rentals', U.int(live.length), `${live.filter(a => a.status === 'open').length} open · ${(d.reservations || []).filter(r => ['pending', 'confirmed'].includes(r.status)).length} reservation(s)`)}
        ${k('t-indigo', 'receipt', 'Invoiced', `<small>${PCRAed.SYM}</small>${m(invTot)}`, `${inv.filter(i => i.status === 'issued').length} invoice(s)`)}
        ${k('t-green', 'cash', 'Paid', `<small>${PCRAed.SYM}</small>${m(paidTot)}`, `${pays.filter(p => p.status === 'posted').length} payment(s)`)}
        ${k(due > 0.005 ? 't-rose' : 't-slate', 'alert', 'Balance due', `<small>${PCRAed.SYM}</small>${m(due)}`, due > 0.005 ? 'still open on the rentals' : 'nothing open')}
        ${k('t-violet', 'wallet', 'Deposits held', `<small>${PCRAed.SYM}</small>${m(held)}`, `credit AED ${m(cr.credit)} · on file AED ${m(cr.deposit)}`)}
      </div>
      ${sec('agr', 'doc', 'Rental contracts', agr.length, agr.length ? `<table class="tbl cu-ht"><thead><tr><th>Contract</th><th>Status</th><th>Vehicle</th><th>Pick-up</th><th>Return</th><th class="r">Rate</th><th class="r">Invoiced</th><th class="r">Paid</th><th class="r">Balance</th><th class="r">Deposit held</th></tr></thead><tbody>
          ${agr.map(a => `<tr class="${a.status === 'cancelled' ? 'cu-void' : ''}"><td><a class="mono cu-link" href="${R}${a.id}" target="_blank" rel="noopener" title="Open in Rentals">${esc(a.no)}</a>${a.res_no ? `<span class="cell-sub">${esc(a.res_no)}</span>` : ''}</td>
            <td>${chipS(a.status)}${a.category ? `<span class="cell-sub">${esc(a.category === 'monthly' ? 'Monthly' : 'Daily')}</span>` : ''}</td>
            <td><b>${esc(a.plate || '')}</b><span class="cell-sub">${esc(a.vehicle || '')}</span></td>
            <td class="nowrap">${dt(a.open_at)}</td><td class="nowrap">${dt(a.returned_at || a.close_at)}${a.returned_at ? '' : '<span class="cell-sub">due</span>'}</td>
            <td class="r mono">${a.rate ? `AED ${m(a.rate)}<span class="cell-sub">/ ${esc(a.rate_basis || '')}</span>` : '—'}</td>
            <td class="r mono">AED ${m(a.invoiced)}</td><td class="r mono">AED ${m(a.paid)}</td>
            <td class="r mono ${Number(a.balance) > 0.005 ? 'cu-due' : ''}">AED ${m(a.balance)}</td><td class="r mono">${Number(a.deposit_held) > 0.005 ? 'AED ' + m(a.deposit_held) : '—'}</td></tr>`).join('')}</tbody></table>`
          : '<p class="muted small">No rental contract in PRS yet.</p>')}
      ${(d.use || []).length ? sec('use', 'gauge', 'Vehicles, exchanges & mileage', d.use.length, global.PCR.vehicleUse(d.use, { contract: true, href: R })) : ''}
      ${deps.length || Number(cr.credit) > 0.005 || Number(cr.deposit) > 0.005 ? sec('dep', 'wallet', 'Deposits & customer credit', deps.length, `
          ${Number(cr.credit) > 0.005 || Number(cr.deposit) > 0.005 ? `<div class="cu-hcredit"><div><small>Customer credit</small><b>${PCRAed.amt(m(cr.credit))}</b></div><div><small>Deposit on file (next rental)</small><b>${PCRAed.amt(m(cr.deposit))}</b></div>
            ${canPay && live[0] ? `<a class="btn btn-sm" href="${R}${live[0].id}/credit" target="_blank" rel="noopener">${icon('wallet')}Credit · pay out / use…</a>` : ''}</div>` : ''}
          ${deps.length ? `<table class="tbl cu-ht"><thead><tr><th>Rental</th><th>Status</th><th class="r">Agreed</th><th class="r">Received</th><th class="r">Refunded</th><th class="r">Held now</th><th class="r">Rental balance</th><th></th></tr></thead><tbody>
            ${deps.map(x => `<tr><td><a class="mono cu-link" href="${R}${x.agreement_id}" target="_blank" rel="noopener">${esc(x.agreement_no)}</a><span class="cell-sub">${dt(x.open_at)}${x.returned_at ? ' – ' + dt(x.returned_at) : ''}</span></td><td>${chipS(x.status)}</td>
              <td class="r mono">AED ${m(x.agreed)}</td><td class="r mono">AED ${m(x.received)}</td><td class="r mono">AED ${m(x.refunded)}</td><td class="r mono"><b>AED ${m(x.held)}</b></td>
              <td class="r mono ${Number(x.balance) > 0.005 ? 'cu-due' : ''}">AED ${m(x.balance)}</td>
              <td class="r nowrap">${Number(x.held) > 0.005 && canPay ? `<a class="btn btn-xs btn-primary" href="${R}${x.agreement_id}/deprefund" target="_blank" rel="noopener" title="Refund the deposit — opens the rental in Rentals">${icon('cash')}Refund</a>` : Number(x.held) > 0.005 ? '<span class="chip sm t-violet">held</span>' : Number(x.received) > 0.005 ? '<span class="chip sm t-green plain">refunded</span>' : '<span class="muted small">not received</span>'}</td></tr>`).join('')}</tbody></table>` : ''}`) : ''}
      ${sec('inv', 'receipt', 'Invoices', inv.length, inv.length ? `<table class="tbl cu-ht"><thead><tr><th>Invoice</th><th>Date</th><th>For</th><th>What</th><th>Status</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Open</th></tr></thead><tbody>
          ${inv.map(i => { const open = i.status === 'issued' ? Number(i.total) - Number(i.paid) : 0; return `<tr class="${i.status === 'void' ? 'cu-void' : ''}"><td class="mono"><b>${esc(i.no)}</b></td><td class="nowrap">${dt(i.date)}</td>
            <td>${i.agreement_id ? `<a class="mono cu-link" href="${R}${i.agreement_id}/money" target="_blank" rel="noopener">${esc(i.agreement_no)}</a>` : esc(i.res_no || '')}</td>
            <td>${esc(i.head || i.kind || '')}${i.period_from ? `<span class="cell-sub">${dt(i.period_from)} – ${dt(i.period_to)}</span>` : ''}</td><td>${chipS(i.status)}</td>
            <td class="r mono">AED ${m(i.total)}</td><td class="r mono">AED ${m(i.paid)}</td><td class="r mono ${open > 0.005 ? 'cu-due' : ''}">${open > 0.005 ? 'AED ' + m(open) : '—'}</td></tr>`; }).join('')}</tbody></table>`
          : '<p class="muted small">No invoice yet.</p>')}
      ${sec('pay', 'cash', 'Payments', pays.length, pays.length ? `<table class="tbl cu-ht"><thead><tr><th>Date</th><th>Receipt</th><th>Type</th><th>Method</th><th>For</th><th>Status</th><th class="r">${PCRAed.SYM}</th></tr></thead><tbody>
          ${pays.map(p => `<tr class="${p.status !== 'posted' ? 'cu-void' : ''}"><td class="nowrap">${dt(p.date)}</td><td class="mono">${esc(p.receipt_no || '—')}</td>
            <td>${esc(KIND[p.kind] || p.kind)}${p.invoice_no ? `<span class="cell-sub">${esc(p.invoice_no)}</span>` : ''}</td>
            <td>${esc(METHOD[p.method] || p.method || '')}${p.card_last4 ? ` <span class="muted">•••• ${esc(p.card_last4)}</span>` : ''}${p.reference ? `<span class="cell-sub">${esc(p.reference)}</span>` : ''}</td>
            <td>${p.agreement_id ? `<a class="mono cu-link" href="${R}${p.agreement_id}/money" target="_blank" rel="noopener">${esc(p.agreement_no)}</a>` : esc(p.res_no || '')}</td>
            <td>${chipS(p.status)}${p.status !== 'posted' && p.reverse_reason ? `<span class="cell-sub">${esc(p.reverse_reason)}</span>` : ''}</td>
            <td class="r mono ${Number(p.amount) < 0 || p.kind === 'deposit_refund' ? 'cu-due' : ''}"><b>AED ${p.kind === 'deposit_refund' ? '−' : ''}${m(p.amount)}</b></td></tr>`).join('')}</tbody></table>`
          : '<p class="muted small">No payment yet.</p>')}
      ${(d.reservations || []).length ? sec('res', 'calendar', 'Reservations (not finalised)', d.reservations.length, `<table class="tbl cu-ht"><thead><tr><th>Reservation</th><th>Status</th><th>Vehicle</th><th>From</th><th>To</th><th>Note</th></tr></thead><tbody>
          ${d.reservations.map(r => `<tr><td><a class="mono cu-link" href="../rentals/#/reservations/open/${r.id}" target="_blank" rel="noopener">${esc(r.no)}</a>${r.contract_no ? `<span class="cell-sub">${esc(r.contract_no)}</span>` : ''}</td><td>${chipS(r.status, r.status.replace('_', '-'))}</td>
            <td><b>${esc(r.plate || '')}</b><span class="cell-sub">${esc(r.vehicle || '')}</span></td><td class="nowrap">${dt(r.open_at)}</td><td class="nowrap">${dt(r.close_at)}</td><td class="small">${esc(r.reason || '')}</td></tr>`).join('')}</tbody></table>`) : ''}
      <div class="cu-hfoot"><span class="muted small">${Number(d.fines) ? `${U.int(d.fines)} traffic fine(s) on the rentals · ` : ''}Refunds, pay-outs and payments open the rental in Rentals — the same steps as there.</span><span class="spacer"></span><button class="btn btn-sm btn-ghost" data-hreload>${icon('refresh')}Reload</button></div>`);
    $('[data-hreload]', box).addEventListener('click', () => this.load(box, c, true));
    this.open = this.open || {};
    $$('[data-hsec]', box).forEach(x => x.addEventListener('toggle', () => { this.open[x.dataset.hsec] = x.open; }));
  }
};

const Views = {
  dashboard(el) {
    const m = Data.mains(), dr = Data.drivers(), all = S.rows;
    if (!m.length) {
      if (S.loadError) { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><div class="dz-ico cu-dz">${icon('alert')}</div><h3>The customer list could not be loaded</h3><p>${esc(S.loadError)}</p><div class="btn-group"><button class="btn btn-primary" data-cu-retry>${icon('refresh')}Try again</button></div></div>`);
        $('[data-cu-retry]', el).addEventListener('click', async () => { S.loadError = null; el.innerHTML = PCRAed.mark('<div class="card">' + (Skel ? Skel.lines([30, 30, 30, 30]) : '') + '</div>'); await Data.load(true); Views.dashboard(el); });
        return; }
      el.innerHTML = PCRAed.mark(`<div class="card empty-state"><div class="dz-ico cu-dz">${icon('people')}</div><h3>The Customers Base is empty</h3>
        <p>Import your existing customer list from Excel (Caryaati <b>CustomerData</b> export or any spreadsheet) — every row is checked before it is saved — or add customers one by one.</p>
        <div class="btn-group">${canC('import') ? `<a class="btn btn-primary" href="#/import">${icon('upload')}Import from Excel</a>` : ''}${canC('add') ? `<button class="btn" data-new-customer>${icon('user-plus')}Add a customer</button>` : ''}</div></div>`);
      const b = $('[data-new-customer]', el); if (b) b.addEventListener('click', () => Form.customer(null));
      return;
    }
    const res = m.filter(c => c.category === 'resident'), tour = m.filter(c => c.category === 'tourist'), comp = m.filter(c => c.companies.length);
    const inc = m.filter(c => !c.complete), uncl = m.filter(c => !c.category);
    const expired = all.filter(c => c.expired.length), soon = all.filter(c => c.expiring.length);
    // most common missing items
    const missCount = {}; inc.forEach(c => (c.missing || []).forEach(k => { missCount[k] = (missCount[k] || 0) + 1; }));
    const topMiss = Object.entries(missCount).sort((a, b) => b[1] - a[1]).slice(0, 7);
    const natCount = {}; m.forEach(c => { const k = c.nationality || '—'; natCount[k] = (natCount[k] || 0) + 1; });
    const topNat = Object.entries(natCount).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const maxNat = topNat.length ? topNat[0][1] : 1;
    const upcoming = [];
    all.forEach(c => [['Emirates ID', c.eid_expiry], ['UAE licence', c.dl_expiry], ['Passport', c.passport_expiry], ['Int. licence', c.idl_expiry]].forEach(([l, d]) => { const st = docState(d); if (st.s === 'soon') upcoming.push({ c, l, d, days: st.days }); }));
    upcoming.sort((a, b) => a.days - b.days);
    const recent = all.slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 7);
    const greet = (h => h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening')(new Date().getHours());
    el.innerHTML = PCRAed.mark(`
      <div class="hero cu-hero">
        <div class="grow"><h2>${greet}, ${esc(String(S.me.full_name || S.me.username).split(' ')[0])}</h2>
          <p>${U.int(m.length)} customers · ${U.int(dr.length)} additional drivers · ${U.int(S.companies.length)} companies · <b>${pctOf(m.length - inc.length, m.length)}%</b> of profiles complete.</p></div>
        <div class="btn-group">
          ${canC('add') ? `<button class="btn btn-primary" data-new-customer>${icon('user-plus')}New customer</button>` : ''}
          ${canCo('add') ? `<button class="btn" data-new-company>${icon('building')}New company</button>` : ''}
          ${canC('import') ? `<a class="btn" href="#/import">${icon('upload')}Import Excel</a>` : ''}
        </div>
      </div>
      <div class="kpis cu-kpis">
        ${kpi('t-orange', 'people', 'Total customers', U.int(m.length), `${U.int(uncl.length)} need classification`, '#/customers/all')}
        ${kpi('t-teal', 'idcard', 'UAE residents', U.int(res.length), `${pctOf(res.length, m.length)}% · Emirates ID + UAE licence`, '#/customers/residents')}
        ${kpi('t-sky', 'globe', 'Tourists', U.int(tour.length), `${pctOf(tour.length, m.length)}% · passport + int. licence`, '#/customers/tourists')}
        ${kpi('t-violet', 'building', 'Company customers', U.int(comp.length), `${U.plural(S.companies.length, 'company', 'companies')}`, '#/customers/company')}
        ${kpi('t-amber', 'alert', 'Incomplete profiles', U.int(inc.length), `<div class="progress" style="margin-top:4px"><span style="width:${pctOf(m.length - inc.length, m.length)}%"></span></div><small>${pctOf(m.length - inc.length, m.length)}% complete</small>`, '#/incomplete')}
        ${kpi('t-indigo', 'steering', 'Additional drivers', U.int(dr.length), `under ${U.plural(m.filter(c => c.drivers).length, 'customer')}`, '#/drivers')}
        ${kpi('t-rose', 'calendar', 'Expired documents', U.int(expired.length), 'customers / drivers with an expired document', '#/customers/all?docs=expired')}
        ${kpi('t-blue', 'clock', `Expiring in ${EXPIRY_SOON} days`, U.int(soon.length), 'renewal reminders', '#/customers/all?docs=soon')}
      </div>
      <div class="grid g-12 cu-dash">
        <div class="card"><div class="card-head"><div><h3>Profile completeness</h3><p>What is missing most often · click to see those customers</p></div></div>
          <div class="card-body">
            <div class="cu-bar2"><span class="ok" style="width:${pctOf(m.length - inc.length, m.length)}%"></span><span class="no" style="width:${pctOf(inc.length, m.length)}%"></span></div>
            <div class="cu-legend"><span><i class="ok"></i>${U.int(m.length - inc.length)} complete</span><span><i class="no"></i>${U.int(inc.length)} incomplete</span></div>
            <div class="cu-miss-list">${topMiss.map(([k, n]) => `<a href="#/incomplete?missing=${k}" class="cu-miss-row"><span>${esc((MISSING[k] || [k])[0])}</span><span class="cu-mbar"><i style="width:${pctOf(n, inc.length)}%"></i></span><b>${U.int(n)}</b></a>`).join('') || '<p class="muted small">Every profile is complete.</p>'}</div>
          </div></div>
        <div class="card"><div class="card-head"><div><h3>Nationalities</h3><p>Top ${topNat.length} · main customers</p></div></div>
          <div class="card-body cu-nat">${topNat.map(([k, n]) => `<a href="#/customers/all?nat=${k === '—' ? '' : k}" class="cu-miss-row"><span>${k === '—' ? '<span class="muted">Not set</span>' : countryCell(k)}</span><span class="cu-mbar t"><i style="width:${pctOf(n, maxNat)}%"></i></span><b>${U.int(n)}</b></a>`).join('')}</div></div>
        <div class="card"><div class="card-head"><div><h3>Documents expiring soon</h3><p>Next ${EXPIRY_SOON} days</p></div></div>
          <div class="card-body"><div class="mini-list">${upcoming.slice(0, 8).map(u => `<a class="mini-item click" href="#/customer/${u.c.id}">${avatar(u.c)}<div class="grow"><b>${esc(u.c.name)}</b><small class="muted">${u.l} · ${U.fmtDate(u.d)}</small></div>${expiryChip(u.d)}</a>`).join('') || '<p class="muted small">Nothing expires in the next 30 days.</p>'}</div>
          ${upcoming.length > 8 ? `<a class="btn btn-sm btn-ghost mt-sm" href="#/customers/all?docs=soon">See all ${upcoming.length}</a>` : ''}</div></div>
        <div class="card"><div class="card-head"><div><h3>Recently updated</h3><p>Latest changes</p></div><span class="spacer"></span>${can('cu.activity') ? `<a class="btn btn-sm btn-ghost" href="#/activity">Activity ${icon('arrow-right')}</a>` : ''}</div>
          <div class="card-body"><div class="mini-list">${recent.map(c => `<a class="mini-item click" href="#/customer/${c.id}">${avatar(c)}<div class="grow"><b>${esc(c.name)}</b><small class="muted">${c.driver_of ? 'Driver of ' + esc(c.mainName) + ' · ' : ''}${esc(ago(c.updated_at))}</small></div>${profileChip(c)}</a>`).join('')}</div></div></div>
      </div>`);
    const nb = $('[data-new-customer]', el); if (nb) nb.addEventListener('click', () => Form.customer(null));
    const nc = $('[data-new-company]', el); if (nc) nc.addEventListener('click', () => Form.company(null));
    // v80: gender is needed on every rental agreement
    const ng = m.filter(c => !c.gender).length;
    if (ng) el.insertAdjacentHTML('afterbegin', PCRAed.mark(`<div class="notice amber cu-gnote">${icon('alert')}<span><b>${U.int(ng)}</b> of ${U.int(m.length)} customers have no gender yet — it is printed on the rental agreement. Open the list, tick them and use <b>Set gender</b>, or set it in each profile.</span><a class="btn btn-sm" href="#/customers/all?gender=none">Set gender</a></div>`));
  },

  customers(el, parts) {
    const [tabRaw] = (parts[0] || 'all').split('?');
    const tab = LIST_TABS[tabRaw] ? tabRaw : 'all';
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const f = S.filters.list = Object.assign({ nat: '', company: '', profile: '', docs: '', source: '', rental: '', gender: '' }, S.filters.list || {}, Object.fromEntries(qs.entries()));
    const base = Data.mains().filter(LIST_TABS[tab][2]);
    const nats = {}; base.forEach(c => { if (c.nationality) nats[c.nationality] = (nats[c.nationality] || 0) + 1; });
    const counts = Object.fromEntries(Object.entries(LIST_TABS).map(([k, t]) => [k, Data.mains().filter(t[2]).length]));
    el.innerHTML = PCRAed.mark(`
      <div class="filter-chips cu-tabsrow">${Object.entries(LIST_TABS).map(([k, t]) => `<a class="fchip ${k === tab ? 'active' : ''}" href="#/customers/${k}">${icon(k === 'all' ? 'people' : k === 'residents' ? 'idcard' : k === 'tourists' ? 'globe' : k === 'company' ? 'building' : 'alert')}${t[0]}<i>${U.int(counts[k])}</i></a>`).join('')}</div>
      <div class="filters">
        <label>${icon('filter')}Nationality <select class="select" data-f="nat"><option value="">All</option>${Object.entries(nats).sort((a, b) => C.name(a[0]).localeCompare(C.name(b[0]))).map(([k, n]) => `<option value="${k}" ${f.nat === k ? 'selected' : ''}>${esc(C.name(k))} (${n})</option>`).join('')}</select></label>
        <label>Company <select class="select" data-f="company"><option value="">All</option><option value="none" ${f.company === 'none' ? 'selected' : ''}>No company</option><option value="any" ${f.company === 'any' ? 'selected' : ''}>Any company</option>${S.companies.map(co => `<option value="${co.id}" ${String(f.company) === String(co.id) ? 'selected' : ''}>${esc(co.name)}</option>`).join('')}</select></label>
        <label>Gender <select class="select" data-f="gender"><option value="">All</option><option value="male" ${f.gender === 'male' ? 'selected' : ''}>Male</option><option value="female" ${f.gender === 'female' ? 'selected' : ''}>Female</option><option value="none" ${f.gender === 'none' ? 'selected' : ''}>Not set (${U.int(base.filter(c => !c.gender).length)})</option></select></label>
        <label>Profile <select class="select" data-f="profile"><option value="">All</option><option value="complete" ${f.profile === 'complete' ? 'selected' : ''}>Complete</option><option value="incomplete" ${f.profile === 'incomplete' ? 'selected' : ''}>Incomplete</option></select></label>
        <label>Documents <select class="select" data-f="docs"><option value="">All</option><option value="expired" ${f.docs === 'expired' ? 'selected' : ''}>Expired</option><option value="soon" ${f.docs === 'soon' ? 'selected' : ''}>Expiring in ${EXPIRY_SOON} days</option><option value="ok" ${f.docs === 'ok' ? 'selected' : ''}>All valid</option><option value="none" ${f.docs === 'none' ? 'selected' : ''}>No documents</option></select></label>
        <label>Rental <select class="select" data-f="rental" data-rental-sel><option value="">All</option>${Object.entries(RENTAL_F).map(([k, x]) => `<option value="${k}" ${f.rental === k ? 'selected' : ''}>${x[0]}</option>`).join('')}</select></label>
        <label>Added <select class="select" data-f="source"><option value="">Any way</option><option value="import" ${f.source === 'import' ? 'selected' : ''}>Imported</option><option value="manual" ${f.source === 'manual' ? 'selected' : ''}>Added here</option></select></label>
        <span class="spacer"></span><button class="btn btn-sm btn-ghost" data-reset>${icon('x')}Clear filters</button>
      </div>
      <div id="cuTable"></div>`);
    const t = new DataTable($('#cuTable', el), {
      title: LIST_TABS[tab][0], exportName: 'customers_' + tab, rowKey: c => c.id, sort: { key: 'name', dir: 'asc' }, canExport: exportOk(), psKey: 'cu_ps', pageSize: 50,
      selectable: canC('edit'), bulk: canC('edit') ? `<span class="muted small">Set gender:</span><button class="btn btn-xs" data-gbulk="male">Male</button><button class="btn btn-xs" data-gbulk="female">Female</button>` : '',
      columns: [Cols.customer, Cols.category, Cols.rental, Cols.mobile, Cols.email, Cols.nationality, Cols.gender, Cols.idDoc, Cols.licence, Cols.companies, Cols.profile, Cols.updated, ...Cols.x],
      onRowClick: openRow, emptyText: 'No customer matches these filters.'
    });
    const apply = () => {
      const rows = base.filter(c => (!f.nat || c.nationality === f.nat)
        && (!f.company || (f.company === 'none' ? !c.companies.length : f.company === 'any' ? c.companies.length : c.companies.includes(+f.company)))
        && (!f.profile || (f.profile === 'complete' ? c.complete : !c.complete))
        && (!f.docs || c.docState === f.docs) && (!f.source || c.source === f.source)
        && (!f.gender || (f.gender === 'none' ? !c.gender : c.gender === f.gender))
        && (!f.rental || !rentalOf(c) || RENTAL_F[f.rental][1](rentalOf(c))));
      t.setRows(rows);
    };
    // rental information comes from the Rental check / PRS rentals; counts show in the Rental filter once loaded
    if (global.CuOutreach) global.CuOutreach.loadStats().then(() => {
      const sel = $('[data-rental-sel]', el); if (!sel || !el.isConnected) return;
      sel.innerHTML = PCRAed.mark(`<option value="">All</option>${Object.entries(RENTAL_F).map(([k, x]) => `<option value="${k}" ${f.rental === k ? 'selected' : ''}>${x[0]} (${U.int(base.filter(c => x[1](rentalOf(c))).length)})</option>`).join('')}`);
      apply();
    });
    $$('[data-f]', el).forEach(s => s.addEventListener('change', () => { f[s.dataset.f] = s.value; apply(); }));
    $('[data-reset]', el).addEventListener('click', () => { S.filters.list = {}; history.replaceState(null, '', '#/customers/' + tab); Views.customers(el, [tab]); });
    // v80: set the gender of the ticked customers
    el.addEventListener('click', async e => { const b = e.target.closest('[data-gbulk]'); if (!b) return;
      const sel = t.selectedRows(); if (!sel.length) return Toast.warn('Tick the customers first.');
      if (!(await Modal.confirm(`Set ${U.plural(sel.length, 'customer')} to ${GENDER[b.dataset.gbulk]}?`, 'Each change is kept in the customer history.', 'Set gender'))) return;
      try { const r = await API.call('cu_gender_bulk', { p_ids: sel.map(c => c.id), p_gender: b.dataset.gbulk });
        sel.forEach(c => { c.gender = b.dataset.gbulk; const raw = S.rawRows.find(a => a[0] === c.id), gi = S.cols.indexOf('gender'); if (raw && gi >= 0) raw[gi] = c.gender; });
        Toast.ok(`${U.plural(r.updated, 'customer')} updated`); apply(); } catch (err) { Toast.err(err.message); } });
    apply();
  },

  incomplete(el) {
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    let only = qs.get('missing') || S.filters.missing || '';
    const inc = Data.mains().filter(c => !c.complete);
    const incDr = Data.drivers().filter(c => !c.complete);
    // v118: numbers that cannot be a WhatsApp number (a digit typed after it, the country code typed twice …)
    const CT = global.PCR.Contact, waOf = c => c.whatsapp || c.mobile || '', wrong = Data.mains().filter(c => waOf(c) && !CT.phone(waOf(c)).ok);
    const counts = {}; inc.forEach(c => (c.missing || []).forEach(k => { counts[k] = (counts[k] || 0) + 1; }));
    el.innerHTML = PCRAed.mark(`
      <div class="notice">${icon('info')}<span><b>${U.int(inc.length)} customers</b> (and ${U.int(incDr.length)} additional drivers) still miss required information. Click <b>Complete</b> to fill in just what is missing — the profile becomes complete by itself once everything required is there. Optional fields (email, address, date of birth…) never make a profile incomplete.</span></div>
      <div class="filter-chips mt">${[['', 'All incomplete', inc.length], ...Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, (MISSING[k] || [k])[0], n])].map(([k, l, n]) => `<button class="fchip ${only === k ? 'active' : ''}" data-miss="${k}">${esc(l)}<i>${U.int(n)}</i></button>`).join('')}
        <button class="fchip ${only === 'drivers' ? 'active' : ''}" data-miss="drivers">${icon('steering')}Additional drivers<i>${U.int(incDr.length)}</i></button>
        <button class="fchip ${only === 'wrongwa' ? 'active' : ''}" data-miss="wrongwa">${icon('whatsapp')}Wrong WhatsApp number<i>${U.int(wrong.length)}</i></button></div>
      <div id="waBulk" class="mt-sm" hidden></div><div id="incTable"></div>`);
    const t = new DataTable($('#incTable', el), {
      title: 'Incomplete profiles', exportName: 'incomplete_profiles', rowKey: c => c.id, sort: { key: 'missing', dir: 'desc' }, canExport: exportOk(), psKey: 'cu_ps', pageSize: 50,
      columns: [Cols.customer, Cols.category, Cols.mobile, Cols.nationality,
        { key: 'missing', label: 'Missing (required)', numeric: true, html: c => only === 'wrongwa' ? waBtn(c) : `<div class="cu-misschips">${(c.missing || []).map(k => `<span class="chip sm t-amber plain">${esc((MISSING[k] || [k])[0])}</span>`).join('')}</div>`, get: c => missingList(c).join(', '), sortGet: c => (c.missing || []).length },
        { key: 'pct', label: 'Done', align: 'right', html: c => `<span class="cu-pct">${completion(c)}%</span>`, sortGet: c => completion(c) },
        Cols.docs,
        { key: 'act', label: '', sortable: false, export: false, html: c => canC('edit') ? (only === 'wrongwa' ? '' : `<button class="btn btn-xs btn-primary" data-complete="${c.id}">${icon('edit')}Complete</button>`) : '' }],
      onRowClick: openRow
    });
    const waBtn = c => { const p = CT.phone(waOf(c)); return `<span class="cu-wafix"><span class="grow"><span class="mono">${CT.html(waOf(c), p)}</span><small>${esc(p.why)}</small></span>${canC('edit') ? `<button class="btn btn-xs btn-primary" data-wa1="${c.id}">${p.fix ? 'Use ' + esc(CT.show(p.fix)) : 'Correct'}</button>` : ''}</span>`; };
    const save1 = async (c, num) => { const x = CT.split(num); await API.call('cu_contact_save', { p_data: { customer_id: c.id, name: c.name, mobile: waOf(c), whatsapp_cc: x.cc, whatsapp_no: x.no, where: 'Wrong numbers' } }); c.whatsapp = num; const i = wrong.indexOf(c); if (i >= 0) wrong.splice(i, 1); };
    const bulk = () => { const b = $('#waBulk', el), clear = c => { const p = CT.phone(waOf(c)); return !!p.fix && p.extra.length <= 2; }, n = wrong.filter(clear).length; b.hidden = only !== 'wrongwa'; if (b.hidden) return; $('[data-miss=wrongwa] i', el).textContent = U.int(wrong.length);
      b.innerHTML = PCRAed.mark(`<div class="notice amber">${icon('whatsapp')}<span><b>${U.int(wrong.length)} customers</b> have a number that WhatsApp cannot use. The right one is saved as their <b>WhatsApp number</b>; the mobile number of the profile stays as it is.</span>${n && canC('edit') ? `<button class="btn btn-sm btn-primary" id="waAll">${icon('check')}Correct the ${U.int(n)} clear ones</button>` : ''}</div>`);
      const go = $('#waAll', b); if (go) go.onclick = async () => { const l = wrong.filter(clear); if (!(await Modal.confirm(`Correct ${l.length} WhatsApp numbers?`, 'Only numbers with an obvious mistake: one or two digits too many at the end, or the country code typed twice. Each change is written in the history of the customer.', 'Correct them'))) return;
        go.disabled = true; let ok = 0, bad = 0; for (const c of l) { try { await save1(c, CT.phone(waOf(c)).fix); ok++; } catch (e) { bad++; } go.textContent = `${ok} of ${l.length}…`; if (!go.isConnected) break; } Toast.ok(`${ok} WhatsApp numbers corrected`, bad ? `${bad} could not be saved` : ''); apply(); }; };
    const apply = () => (bulk(), $('#incTable', el).classList.toggle('is-wa', only === 'wrongwa'), 0) || t.setRows(only === 'wrongwa' ? wrong.slice() : only === 'drivers' ? incDr : (only ? inc.filter(c => (c.missing || []).includes(only)) : inc));
    $$('[data-miss]', el).forEach(b => b.addEventListener('click', () => { only = b.dataset.miss; S.filters.missing = only; $$('[data-miss]', el).forEach(x => x.classList.toggle('active', x === b)); history.replaceState(null, '', '#/incomplete' + (only && only !== 'drivers' ? '?missing=' + only : '')); apply(); }));
    $('#incTable', el).addEventListener('click', async e => { const b = e.target.closest('[data-wa1]'); if (!b) return; e.stopPropagation(); const c = S.byId.get(+b.dataset.wa1), p = CT.phone(waOf(c)); b.disabled = true;
      try { if (p.fix) { await save1(c, p.fix); Toast.ok('WhatsApp number saved', `${c.name} · ${CT.show(p.fix)}`); } else { const n = await CT.whatsapp({ number: waOf(c), customerId: c.id, name: c.name, email: c.email, where: 'Wrong numbers' }); if (n) { c.whatsapp = n; const i = wrong.indexOf(c); if (i >= 0) wrong.splice(i, 1); } } apply(); } catch (err) { b.disabled = false; Toast.err('Not saved', err.message); } }, true);
    $('#incTable', el).addEventListener('click', e => { const b = e.target.closest('[data-complete]'); if (!b) return; e.stopPropagation(); const c = S.byId.get(+b.dataset.complete); Form.customer(c.id, { focus: c.missing }); }, true);
    apply();
  },

  drivers(el) {
    const list = Data.drivers();
    el.innerHTML = PCRAed.mark(`<div class="notice">${icon('steering')}<span>Additional drivers are authorised drivers registered under a main customer. Each has an own profile and documents, follows the same resident / tourist rules and can be found with the search. Add them from the main customer's profile.</span></div><div id="drvTable" class="mt"></div>`);
    const t = new DataTable($('#drvTable', el), {
      title: 'Additional drivers', exportName: 'additional_drivers', rowKey: c => c.id, sort: { key: 'name', dir: 'asc' }, canExport: exportOk(), psKey: 'cu_ps', pageSize: 50,
      columns: [Cols.customer, { key: 'mainName', label: 'Main customer', html: c => `<a href="#/customer/${c.driver_of}" class="cu-link">${esc(c.mainName)}</a>` }, Cols.category, Cols.mobile, Cols.nationality, Cols.idDoc, Cols.licence, Cols.profile, Cols.updated, ...Cols.x],
      onRowClick: openRow, emptyText: 'No additional drivers yet.'
    });
    t.setRows(list);
  },

  companies(el) {
    el.innerHTML = PCRAed.mark(`<div class="section-head"><div><h2>Companies</h2><p>Register a company, then assign existing customers to it. Customers stay in the main Customers Base — a company only links to them.</p></div><span class="spacer"></span>
      ${canCo('add') ? `<button class="btn btn-primary" data-new-company>${icon('plus')}New company</button>` : ''}</div><div id="coTable"></div>`);
    const t = new DataTable($('#coTable', el), {
      title: 'Companies', exportName: 'companies', rowKey: co => co.id, sort: { key: 'name', dir: 'asc' }, canExport: exportOk(), pageSize: 50,
      columns: [
        { key: 'name', label: 'Company', html: co => `<div class="cu-name"><span class="cu-av t-violet">${icon('building')}</span><span><b>${esc(co.name)}</b><small>${co.address ? esc(co.address) : '&nbsp;'}</small></span></div>` },
        { key: 'trn', label: 'TRN', html: co => co.trn ? `<span class="mono small">${esc(co.trn)}</span>` : '<span class="muted">—</span>' },
        { key: 'trade_licence', label: 'Trade licence', html: co => co.trade_licence ? `<span class="mono small">${esc(co.trade_licence)}</span>` : '<span class="muted">—</span>' },
        { key: 'contact', label: 'Contact', html: co => [co.mobile ? `<span class="mono small">${esc(phoneText(co.mobile))}</span>` : '', co.email ? `<span class="cell-sub">${esc(co.email)}</span>` : ''].join('') || '<span class="muted">—</span>', get: co => [co.mobile, co.email].filter(Boolean).join(' ') },
        { key: 'members', label: 'Customers', align: 'right', numeric: true, html: co => `<b>${U.int(co.members || 0)}</b>` },
        { key: 'updated_at', label: 'Updated', html: co => `<span class="muted small">${esc(ago(co.updated_at))}</span>` }],
      onRowClick: co => { location.hash = '#/company/' + co.id; }, emptyText: 'No companies yet.'
    });
    t.setRows(S.companies);
    const b = $('[data-new-company]', el); if (b) b.addEventListener('click', () => Form.company(null));
  },

  async company(el, parts) {
    const id = +parts[0];
    if (!id) { location.hash = '#/companies'; return; }
    if (!S.company || S.company.company.id !== id) el.innerHTML = '<div class="skeleton" style="height:160px"></div>';
    let d;
    try { d = await API.call('cu_company_get', { p_id: id }); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Company not found</h3><p>${esc(errMsg(e))}</p><a class="btn" href="#/companies">Back to companies</a></div>`); return; }
    if (S.drawer !== 'company' || S.drawerId !== id) return;
    Side.title('view', 'Company', `${U.plural(d.members.filter(x => !x.archived).length, 'customer')}`);
    S.company = d;
    const co = d.company, members = d.members.filter(x => !x.archived);
    const mob = co.mobile_no ? (co.mobile_cc || '') + co.mobile_no : '';
    el.innerHTML = PCRAed.mark(`
      <div class="card cu-head">
        <span class="cu-av lg t-violet">${icon('building')}</span>
        <div class="grow"><h2>${esc(co.name)}${co.archived ? ' <span class="chip t-slate">Archived</span>' : ''}</h2>
          <div class="cu-head-meta">${co.trn ? `<span>TRN <b class="mono">${esc(co.trn)}</b></span>` : ''}${co.trade_licence ? `<span>Trade licence <b class="mono">${esc(co.trade_licence)}</b></span>` : ''}
          ${mob ? `<a href="tel:+${esc(mob)}">${icon('phone')}${esc(phoneText(mob))}</a>` : ''}${co.email ? `<a href="mailto:${esc(U.emailTo(co.email))}">${icon('mail')}${esc(co.email)}</a>` : ''}${co.address ? `<span>${icon('home')}${esc(co.address)}</span>` : ''}</div>
          ${co.notes ? `<p class="muted small mt-sm">${esc(co.notes)}</p>` : ''}</div>
        <div class="btn-group">
          ${canCo('edit') && !co.archived ? `<button class="btn btn-primary" data-assign>${icon('user-plus')}Assign customers</button><button class="btn" data-edit>${icon('edit')}Edit</button>` : ''}
          ${canCo('delete') ? `<button class="btn btn-ghost" data-archive>${icon('archive')}${co.archived ? 'Restore' : 'Archive'}</button>` : ''}
        </div>
      </div>
      <div class="grid g-12 cu-cols mt">
        <div><div class="section-head cu-sh"><div><h3>Customers of this company <span class="muted">(${members.length})</span></h3><p>Select customers to remove them or move them to another company. Removing never deletes a customer.</p></div></div>
          <div id="memTable"></div></div>
        <div class="card cu-side"><div class="card-head"><h3>History</h3></div><div class="card-body">${timeline(d.events)}</div></div>
      </div>`);
    const t = new DataTable($('#memTable', el), {
      title: co.name + ' - customers', exportName: 'company_customers', rowKey: x => x.id, sort: { key: 'name', dir: 'asc' }, canExport: exportOk(), selectable: canCo('edit'),
      bulk: canCo('edit') ? `<button class="btn btn-xs" data-transfer>${icon('swap')}Move to another company</button><button class="btn btn-xs btn-danger" data-remove>${icon('x')}Remove from company</button>` : '',
      columns: [
        { key: 'name', label: 'Customer', html: x => { const c = S.byId.get(x.id) || x; return `<div class="cu-name">${avatar(c)}<span><b>${esc(x.name)}</b><small>${x.role ? esc(x.role) + ' · ' : ''}added ${esc(U.fmtDate(x.added_at))}${x.added_by ? ' by ' + esc(x.added_by) : ''}</small></span></div>`; } },
        { key: 'category', label: 'Category', html: x => catChip(S.byId.get(x.id) || x, true) },
        { key: 'mobile', label: 'Mobile', html: x => x.mobile ? `<span class="mono small">${esc(phoneText(x.mobile))}</span>` : '<span class="muted">—</span>' },
        { key: 'email', label: 'Email', html: x => x.email ? esc(x.email) : '<span class="muted">—</span>' },
        { key: 'nationality', label: 'Nationality', html: x => countryCell(x.nationality) },
        { key: 'complete', label: 'Profile', html: x => profileChip(S.byId.get(x.id) || x) }],
      onRowClick: x => { location.hash = '#/customer/' + x.id; }, emptyText: 'No customers assigned yet — use “Assign customers”.'
    });
    t.setRows(members);
    const reload = async () => { await Data.load(); Views.company(el, [String(id)]); };
    const as = $('[data-assign]', el);
    if (as) as.addEventListener('click', () => Form.pickCustomers({ title: `Assign customers to ${esc(co.name)}`, sub: 'Search the whole Customers Base and tick one or more customers.', withRole: true, exclude: new Set(members.map(x => x.id)),
      onOk: async (ids, role) => { try { const r = await API.call('cu_assign', { p_company: id, p_customers: ids, p_role: role || null }); Toast.ok('Customers assigned', `${r.changed} assigned to ${co.name}`); await reload(); } catch (e) { Toast.err('Not assigned', errMsg(e)); return false; } } }));
    const ed = $('[data-edit]', el); if (ed) ed.addEventListener('click', () => Form.company(id));
    const ar = $('[data-archive]', el);
    if (ar) ar.addEventListener('click', async () => {
      if (!(await Modal.confirm(co.archived ? 'Restore this company?' : 'Archive this company?', co.archived ? 'It comes back to the companies list.' : 'It leaves the companies list. Its customers and their profiles are not changed. You can restore it from here.', co.archived ? 'Restore' : 'Archive', !co.archived))) return;
      try { await API.call('cu_archive_company', { p_id: id, p_archive: !co.archived }); Toast.ok(co.archived ? 'Company restored' : 'Company archived'); await Data.load(); if (co.archived) reload(); else location.hash = '#/companies'; } catch (e) { Toast.err('Not changed', errMsg(e)); }
    });
    $('#memTable', el).addEventListener('click', async e => {
      const rm = e.target.closest('[data-remove]'), tr = e.target.closest('[data-transfer]');
      if (!rm && !tr) return;
      const ids = t.selectedRows().map(x => x.id);
      if (!ids.length) return;
      if (rm) {
        if (!(await Modal.confirm(`Remove ${U.plural(ids.length, 'customer')} from ${esc(co.name)}?`, 'Only the link to the company is removed — the customer profiles stay in the Customers Base.', 'Remove', true))) return;
        try { await API.call('cu_assign', { p_company: id, p_customers: ids, p_remove: true }); Toast.ok('Removed from the company'); await reload(); } catch (err) { Toast.err('Not removed', errMsg(err)); }
      } else {
        Form.pickCompany({ title: `Move ${U.plural(ids.length, 'customer')} to…`, sub: `From ${esc(co.name)} to another company.`, exclude: new Set([id]), okLabel: 'Move', onOk: async to => {
          try { for (const cid of ids) await API.call('cu_transfer', { p_customer: cid, p_from: id, p_to: to }); Toast.ok('Customers moved', `${ids.length} → ${(S.compById.get(to) || {}).name || ''}`); await reload(); } catch (err) { Toast.err('Not moved', errMsg(err)); return false; }
        } });
      }
    });
  },

  async archived(el) {
    el.innerHTML = '<div class="skeleton" style="height:120px"></div>';
    let list = [];
    try { list = await API.call('cu_archived'); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${esc(errMsg(e))}</span></div>`); return; }
    el.innerHTML = PCRAed.mark(`<div class="notice">${icon('archive')}<span>Archived customers and removed additional drivers are kept here with their full history. Nothing is ever deleted — restore them any time.</span></div><div id="arTable" class="mt"></div>`);
    const t = new DataTable($('#arTable', el), {
      title: 'Archived', exportName: 'archived_customers', rowKey: x => x.id, sort: { key: 'archived_at', dir: 'desc' }, canExport: exportOk(),
      columns: [
        { key: 'name', label: 'Name', html: x => `<b>${esc(x.name)}</b>${x.driver_of ? '<span class="cell-sub">Additional driver</span>' : ''}` },
        { key: 'category', label: 'Category', html: x => catChip(x, true) },
        { key: 'mobile', label: 'Mobile', html: x => x.mobile ? `<span class="mono small">${esc(phoneText(x.mobile))}</span>` : '—' },
        { key: 'archived_at', label: 'Archived', html: x => `${esc(U.fmtTS(x.archived_at))}<span class="cell-sub">${esc(x.archived_by || '')}</span>` },
        { key: 'act', label: '', sortable: false, export: false, html: x => (x.driver_of ? canC('edit') : canC('delete')) ? `<button class="btn btn-xs" data-restore="${x.id}">${icon('refresh')}Restore</button>` : '' }],
      onRowClick: x => { location.hash = '#/customer/' + x.id; }
    });
    t.setRows(list);
    $('#arTable', el).addEventListener('click', async e => {
      const b = e.target.closest('[data-restore]'); if (!b) return; e.stopPropagation();
      try { await API.call('cu_archive', { p_id: +b.dataset.restore, p_archive: false }); Toast.ok('Restored'); await Data.load(); Views.archived(el); } catch (err) { Toast.err('Not restored', errMsg(err)); }
    }, true);
  },

  async activity(el) {
    el.innerHTML = '<div class="skeleton" style="height:120px"></div>';
    let list = [];
    try { list = await API.call('cu_events', { p_limit: 3000 }); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${esc(errMsg(e))}</span></div>`); return; }
    el.innerHTML = PCRAed.mark(`<div class="log-bar">${PCR.Shell.logsBtn('customers')}</div><div id="acTable"></div>`); const lg = $('[data-logs]', el); if (lg) lg.addEventListener('click', () => PCR.Shell.logs(['customers'], () => Views.activity(el)));
    const KIND = { created: 'green', updated: 'blue', imported: 'teal', archived: 'slate', restored: 'green', assigned: 'violet', removed: 'amber', transferred: 'indigo', driver: 'sky' };
    const t = new DataTable($('#acTable', el), {
      title: 'Customers Base activity', exportName: 'customers_activity', rowKey: x => x.id, sort: { key: 'at', dir: 'desc' }, canExport: exportOk(), pageSize: 50,
      columns: [
        { key: 'at', label: 'When', type: 'date', dt: true, html: x => `<span class="nowrap">${esc(U.fmtTS(x.at))}</span>` },
        { key: 'username', label: 'User' },
        { key: 'kind', label: 'Action', html: x => `<span class="chip sm t-${KIND[x.kind] || 'slate'}">${esc(x.kind)}</span>` },
        { key: 'subject', label: 'Customer / company', html: x => x.customer_id ? `<a class="cu-link" href="#/customer/${x.customer_id}">${esc(x.customer_name || '#' + x.customer_id)}</a>${x.company_name ? `<span class="cell-sub">${esc(x.company_name)}</span>` : ''}` : x.company_id ? `<a class="cu-link" href="#/company/${x.company_id}">${esc(x.company_name || '#' + x.company_id)}</a>` : '—', get: x => [x.customer_name, x.company_name].filter(Boolean).join(' · ') },
        { key: 'summary', label: 'What happened', html: x => `<span class="cu-sum">${esc(x.summary || '')}</span>` }]
    });
    t.setRows(list);
  },

  async customer(el, parts) {
    const id = +parts[0];
    if (!id) { location.hash = '#/customers/all'; return; }
    if (!S.profile || S.profile.customer.id !== id) el.innerHTML = '<div class="skeleton" style="height:140px"></div><div class="skeleton mt" style="height:320px"></div>';
    let d;
    try { d = await API.call('cu_get', { p_id: id }); }
    catch (e) { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><div class="dz-ico">${icon('people')}</div><h3>Customer not found</h3><p>${esc(errMsg(e))}</p><a class="btn" href="#/customers/all">All customers</a></div>`); return; }
    if (S.drawer !== 'customer' || S.drawerId !== id) return;
    S.profile = d;
    const c = d.customer, isDriver = !!c.driver_of;
    if (!c.archived) Data.upsert(c);
    const row = S.byId.get(c.id) || Data.enrich(Object.assign({ companies: [], missing: c.missing }, c, { mobile: c.mobile_no ? c.mobile_cc + c.mobile_no : '', residence: c.residence_country, verified: c.category_verified }));
    Side.title('view', isDriver ? 'Additional driver' : 'Customer profile', isDriver ? `of ${esc((d.main || {}).name || '')}` : (c.caryaati_id ? `Caryaati #${esc(c.caryaati_id)}` : ''));
    const pct = completion(c), missing = missingList(c), opt = optionalMissing(row);
    const mob = c.mobile_no ? c.mobile_cc + c.mobile_no : '';
    const wa = c.whatsapp_same === false ? (c.whatsapp_no ? (c.whatsapp_cc || '') + c.whatsapp_no : '') : mob;
    const editable = canC('edit') && !c.archived, CT = global.PCR.Contact, waP = CT.phone(wa);
    const item = (label, value, opt2 = {}) => `<div class="cu-kv ${opt2.miss ? 'miss' : ''}"><span>${label}${opt2.req ? ' <i class="req">*</i>' : ''}</span><b class="${opt2.mono ? 'mono' : ''}">${value || (opt2.miss ? `<span class="cu-missing">${icon('alert')}Missing</span>` : '<span class="muted">—</span>')}</b></div>`;
    const has = k => (c.missing || []).includes(k);
    const docCard = key => {
      const D = DOCS[key];
      const no = c[D.no]; if (!no && !c[D.expiry]) return '';
      const st = docState(c[D.expiry]);
      return `<div class="cu-doc ${st.s}"><div class="cu-doc-h">${icon(D.icon)}<b>${D.label}</b>${D.type && c[D.type] ? `<small class="muted">· ${esc(c[D.type])}</small>` : ''}<span class="spacer"></span>${expiryChip(c[D.expiry])}</div>
        <div class="cu-doc-g">${item('Number', no ? esc(key === 'eid' && !eidOk(no) ? no : no) + (key === 'eid' && !eidOk(no) ? ' <span class="chip sm t-rose">not valid</span>' : '') : '', { mono: true, miss: !no && has(D.no) })}
        ${D.issue ? item('Issued', c[D.issue] ? U.fmtDate(c[D.issue]) : '') : ''}${item('Expires', c[D.expiry] ? U.fmtDate(c[D.expiry]) : '', { miss: has(D.expiry) })}${item('Issuing country', c[D.country] ? countryCell(c[D.country]) : '')}</div></div>`;
    };
    const reqDocs = cat => cat === 'resident' ? ['eid', 'dl'] : cat === 'tourist' ? ['passport', 'idl'] : [];
    const emptyDoc = key => { const D = DOCS[key]; return `<div class="cu-doc missing"><div class="cu-doc-h">${icon(D.icon)}<b>${D.label}</b><span class="spacer"></span><span class="chip sm t-amber">Required · missing</span></div>${editable ? `<button class="btn btn-xs" data-fix="${D.no}">${icon('plus')}Add ${D.label.toLowerCase()}</button>` : ''}</div>`; };
    const cat = c.category || c.doc_type;
    const idDocs = ['eid', 'passport', 'id2'].map(k => docCard(k) || (reqDocs(cat).includes(k) ? emptyDoc(k) : '')).join('');
    const dlDocs = ['dl', 'idl'].map(k => docCard(k) || (reqDocs(cat).includes(k) ? emptyDoc(k) : '')).join('');
    el.innerHTML = PCRAed.mark(`
      ${isDriver ? `<a class="cu-back" href="#/customer/${c.driver_of}">${icon('arrow-right')}${esc((d.main || {}).name || 'Main customer')}</a>` : ''}
      ${c.archived ? `<div class="notice amber">${icon('archive')}<span>This ${isDriver ? 'additional driver' : 'customer'} is <b>archived</b> (${esc(U.fmtTS(c.archived_at))}${c.archived_by ? ' by ' + esc(c.archived_by) : ''}). The profile is kept; restore it to use it again.</span></div>` : ''}
      <div class="card cu-head">
        ${avatar(row, 'lg')}
        <div class="grow">
          <h2>${esc(c.name)} ${catChip(row)}${isDriver ? ' <span class="chip t-indigo">Additional driver</span>' : ''}</h2>
          <div class="cu-head-meta">
            ${mob ? `<a href="tel:+${esc(mob)}" title="Call">${icon('phone')}${esc(phoneText(mob))}</a>` : '<span class="cu-missing">' + icon('alert') + 'No mobile</span>'}
            ${wa ? `<a href="https://wa.me/${esc(waP.num || wa)}" target="_blank" rel="noopener" data-waopen title="${waP.ok ? 'Open WhatsApp' : 'Wrong number — press to correct it'}">${icon('whatsapp')}${waP.ok ? 'WhatsApp' : `<span class="ct-wrongtxt">WhatsApp: wrong number</span>`}</a>` : ''}
            ${c.email ? `<a href="mailto:${esc(U.emailTo(c.email))}">${icon('mail')}${esc(c.email)}</a>` : ''}
            ${c.nationality ? `<span>${countryCell(c.nationality)}</span>` : ''}
            ${c.caryaati_id ? `<span>Caryaati <b class="mono">#${esc(c.caryaati_id)}</b></span>` : ''}
          </div>
        </div>
        <div class="cu-head-ring" title="Profile completion">${ring(pct, 58)}<small>${c.complete ? 'Complete' : U.plural(missing.length, 'item') + ' missing'}</small></div>
        <div class="btn-group cu-head-act">
          ${!isDriver && !c.archived && can('ra.reservations', 'add') ? `<a class="btn btn-primary" href="../rentals/#/reservations/new/customer/${c.id}" title="Open a new reservation with this customer chosen">${icon('calendar')}Create reservation</a>` : ''}
          ${editable ? `<button class="btn ${!isDriver && !c.archived && can('ra.reservations', 'add') ? '' : 'btn-primary'}" data-edit>${icon('edit')}Edit</button>` : ''}
          ${!isDriver && canC('add') && !c.archived ? `<button class="btn" data-add-driver>${icon('steering')}Add driver</button>` : ''}
          ${!isDriver && canCo('edit') && !c.archived ? `<button class="btn" data-add-company>${icon('building')}Assign company</button>` : ''}
          ${(isDriver ? canC('edit') : canC('delete')) ? `<button class="btn btn-ghost" data-archive>${icon(c.archived ? 'refresh' : 'archive')}${c.archived ? 'Restore' : 'Archive'}</button>` : ''}
        </div>
      </div>
      ${(() => { if (S.cuTab === undefined) { try { S.cuTab = sessionStorage.getItem('cu_ptab') || 'profile'; } catch (e2) { S.cuTab = 'profile'; } } return ''; })()}
      ${!isDriver && can('ra.agreements', 'view') ? `<div class="cu-ptabs" role="tablist"><button type="button" role="tab" data-ptab="profile" class="${S.cuTab !== 'history' ? 'on' : ''}">${icon('user')}Profile</button><button type="button" role="tab" data-ptab="history" class="${S.cuTab === 'history' ? 'on' : ''}">${icon('history')}History<small>rentals · payments · invoices · deposits</small></button></div>` : ''}
      <div data-cupane="profile" ${S.cuTab === 'history' && !isDriver && can('ra.agreements', 'view') ? 'hidden' : ''}>
      <div class="cu-prof mt">
        <div class="cu-prof-main">
          <div class="card"><div class="card-head"><h3>${icon('user')}Personal information</h3><span class="spacer"></span>${editable ? `<button class="btn btn-xs btn-ghost" data-edit-tab="general">${icon('edit')}Edit</button>` : ''}</div>
            <div class="card-body cu-kvs">
              ${item('Full name', esc(c.name), { req: true })}
              ${item('Category', catOf(row).label + (c.category && !c.category_verified ? ' <small class="muted">(chosen — documents not entered yet)</small>' : c.category ? ' <small class="muted">(from documents)</small>' : ''), { miss: has('documents') })}
              ${item('Nationality', c.nationality ? countryCell(c.nationality) : '', { req: true, miss: has('nationality') })}
              ${item('Country of residence', c.residence_country ? countryCell(c.residence_country) : '')}
              ${c.driver_of ? (c.gender ? item('Gender', GENDER[c.gender]) : '') : item('Gender', GENDER[c.gender] || '', { req: true, miss: !c.gender })}
              ${item('Date of birth', c.dob ? U.fmtDate(c.dob) + ` <small class="muted">(${Math.floor((Date.now() - new Date(c.dob)) / 3.15576e10)} years)</small>` : '')}
              ${item('Residence address', c.address ? esc(c.address) : '')}
            </div></div>
          <div class="card"><div class="card-head"><h3>${icon('phone')}Contact information</h3><span class="spacer"></span>${editable ? `<button class="btn btn-xs btn-ghost" data-edit-tab="general">${icon('edit')}Edit</button>` : ''}</div>
            <div class="card-body cu-kvs">
              ${item('Mobile', mob ? `<a href="tel:+${esc(mob)}" class="mono">${esc(phoneText(mob))}</a>` : (c.mobile_raw ? `<span class="chip sm t-amber" title="As imported — could not be read">${esc(c.mobile_raw)}</span>` : ''), { req: true, miss: has('mobile') })}
              ${item('WhatsApp', wa ? `<a href="https://wa.me/${esc(waP.num || wa)}" target="_blank" rel="noopener" class="mono" data-waopen>${waP.ok ? esc(CT.show(waP.num)) : CT.html(wa, waP)}</a>${waP.ok ? '' : ` <span class="chip sm t-rose" title="${esc(waP.why)}">wrong number</span>${editable ? ' <button type="button" class="btn btn-xs" data-wafix>Correct</button>' : ''}`}${c.whatsapp_same !== false ? ' <small class="muted">(same as mobile)</small>' : ''}` : '')}
              ${item('Email', c.email ? `<a href="mailto:${esc(U.emailTo(c.email))}">${esc(c.email)}</a>` + (has('email_invalid') ? ' <span class="chip sm t-rose">not valid</span>' : '') : '')}
            </div></div>
          <div class="card"><div class="card-head"><h3>${icon('idcard')}Identification documents</h3><span class="spacer"></span>${editable ? `<button class="btn btn-xs btn-ghost" data-edit-tab="documents">${icon('edit')}Edit</button>` : ''}</div>
            <div class="card-body cu-docs-v">${idDocs || `<p class="muted small">No identification document yet.${editable ? ' <a href="#" data-edit-tab="documents">Add one</a>' : ''}</p>`}</div></div>
          <div class="card"><div class="card-head"><h3>${icon('steering')}Driving licence</h3><span class="spacer"></span>${editable ? `<button class="btn btn-xs btn-ghost" data-edit-tab="documents">${icon('edit')}Edit</button>` : ''}</div>
            <div class="card-body cu-docs-v">${dlDocs || `<p class="muted small">No driving licence yet.${editable ? ' <a href="#" data-edit-tab="documents">Add one</a>' : ''}</p>`}</div></div>
          ${!isDriver ? `<div class="card"><div class="card-head"><h3>${icon('steering')}Additional drivers <span class="muted">(${d.drivers.length})</span></h3><span class="spacer"></span>${canC('add') && !c.archived ? `<button class="btn btn-xs" data-add-driver>${icon('plus')}Add driver</button>` : ''}</div>
            <div class="card-body">${d.drivers.length ? `<div class="cu-drv">${d.drivers.map(x => { const r = S.byId.get(x.id) || x; return `<div class="cu-drv-i" data-open-customer="${x.id}">${avatar(Object.assign({}, r, { driver_of: 0 }))}<div class="grow"><b>${esc(x.name)}</b>
              <small>${[x.mobile_no ? phoneText(x.mobile_cc + x.mobile_no) : '', x.dl_no ? 'UAE licence ' + esc(x.dl_no) : x.idl_no ? 'Int. licence ' + esc(x.idl_no) : 'No licence yet'].filter(Boolean).join(' · ')}</small></div>
              ${expiryChip(x.dl_expiry || x.idl_expiry, true)}${x.complete ? '<span class="chip sm t-green">Complete</span>' : `<span class="chip sm t-amber" title="${esc(missingList(x).join(', '))}">${(x.missing || []).length} missing</span>`}
              ${canC('edit') ? `<button class="icon-btn sm ghost" data-edit-driver="${x.id}" title="Edit driver">${icon('edit')}</button><button class="icon-btn sm ghost" data-remove-driver="${x.id}" title="Remove driver">${icon('x')}</button>` : ''}</div>`; }).join('')}</div>`
              : '<p class="muted small">No additional drivers. Add the people allowed to drive this customer\'s rentals — each gets an own profile with documents.</p>'}
              ${d.archived_drivers ? `<p class="muted small mt-sm">${U.plural(d.archived_drivers, 'removed driver')} kept in <a href="#/archived">Archived</a>.</p>` : ''}</div></div>` : ''}
          ${d.contracts ? `<div class="card"><div class="card-head"><h3>${icon('doc')}Rental contracts <span class="muted">(${d.contracts.length})</span></h3><span class="spacer"></span><small class="muted">From Deposit Waiver · matched by mobile + first name</small></div>
            <div class="card-body">${d.contracts.length ? `<div class="cu-ktable-w"><table class="tbl cu-ktable"><thead><tr><th>Contract</th><th>Vehicle</th><th>Pick-up</th><th>Return</th><th class="right">Total</th><th>Status</th></tr></thead><tbody>
              ${d.contracts.map(k => `<tr><td class="mono">${esc(k.contract_no)}</td><td>${esc(k.vehicle || '')}<span class="cell-sub">${esc(k.plate || '')}</span></td><td class="nowrap">${esc(U.fmtDate(k.pickup_at))}</td><td class="nowrap">${esc(U.fmtDate(k.dropoff_at))}</td><td class="right">${k.total_amount != null ? 'AED ' + U.money(k.total_amount) : ''}</td><td>${esc(k.status || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">No rental contract found for this mobile number.</p>'}</div></div>` : ''}
        </div>
        <div class="cu-prof-side">
          <div class="card"><div class="card-head"><h3>${icon('check')}Profile completion</h3></div>
            <div class="card-body">
              <div class="cu-comp">${ring(pct, 64)}<div><b>${c.complete ? 'Profile complete' : `${missing.length} required item${missing.length === 1 ? '' : 's'} missing`}</b><small class="muted">${c.complete ? 'Everything required is filled in.' : 'Fill these in — the status updates by itself.'}</small></div></div>
              ${missing.length ? `<ul class="cu-mlist">${(c.missing || []).map(k => `<li>${icon('alert')}<span>${esc((MISSING[k] || [k])[0])}</span>${editable ? `<button class="btn btn-xs btn-ghost" data-fix="${k}">Add</button>` : ''}</li>`).join('')}</ul>` : ''}
              ${editable && missing.length ? `<button class="btn btn-primary btn-sm cu-w100" data-complete>${icon('edit')}Complete the profile</button>` : ''}
              ${opt.length ? `<p class="muted small mt-sm">Optional, not filled: ${esc(opt.join(', '))}</p>` : ''}
              ${row.expired.length ? `<div class="notice rose mt-sm">${icon('calendar')}<span>Expired: <b>${esc(row.expired.join(', '))}</b></span></div>` : ''}
              ${row.expiring.length ? `<div class="notice amber mt-sm">${icon('clock')}<span>Expiring within ${EXPIRY_SOON} days: <b>${esc(row.expiring.join(', '))}</b></span></div>` : ''}
            </div></div>
          ${!isDriver ? `<div class="card"><div class="card-head"><h3>${icon('building')}Company assignments</h3><span class="spacer"></span>${canCo('edit') && !c.archived ? `<button class="btn btn-xs" data-add-company>${icon('plus')}Assign</button>` : ''}</div>
            <div class="card-body">${d.companies.length ? `<div class="mini-list">${d.companies.map(co => `<div class="mini-item click" data-open-company="${co.id}"><span class="cu-av t-violet">${icon('building')}</span><div class="grow"><b>${esc(co.name)}</b><small class="muted">${co.role ? esc(co.role) + ' · ' : ''}since ${esc(U.fmtDate(co.added_at))}</small></div>
              ${canCo('edit') ? `<button class="icon-btn sm ghost" data-transfer-co="${co.id}" title="Move to another company">${icon('swap')}</button><button class="icon-btn sm ghost" data-remove-co="${co.id}" title="Remove from this company">${icon('x')}</button>` : ''}</div>`).join('')}</div>`
              : '<p class="muted small">Not linked to a company. A customer keeps the own category (resident / tourist) when linked.</p>'}</div></div>` : ''}
          <div class="card"><div class="card-head"><h3>${icon('clock')}Record history</h3></div>
            <div class="card-body cu-hist">${timeline(d.events)}</div>
            <div class="card-foot cu-upd"><span>Created ${esc(U.fmtTS(c.created_at))}${c.created_by ? ' by ' + esc(c.created_by) : ''}${c.source === 'import' ? ' · imported' + (c.import_file ? ' from ' + esc(c.import_file) : '') : ''}</span>
              <span><b>Last updated</b> ${esc(U.fmtTS(c.updated_at))}${c.updated_by ? ' by ' + esc(c.updated_by) : ''}</span></div></div>
          ${c.notes ? `<div class="card"><div class="card-head"><h3>${icon('note')}Notes</h3></div><div class="card-body"><p class="cu-notes">${esc(c.notes)}</p></div></div>` : ''}
        </div>
      </div>      </div>
      <div data-cupane="history" class="cu-hpane" ${S.cuTab === 'history' && !isDriver && can('ra.agreements', 'view') ? '' : 'hidden'}></div>`);
    if (global.CuOutreach && !isDriver && !c.archived) global.CuOutreach.profile(el, c, row);
    // v96: Profile | History (the history is loaded only when the tab is opened)
    const showTab = t => { S.cuTab = t; try { sessionStorage.setItem('cu_ptab', t); } catch (e2) { /* private mode */ }  $$('[data-ptab]', el).forEach(b => b.classList.toggle('on', b.dataset.ptab === t)); $$('[data-cupane]', el).forEach(x => { x.hidden = x.dataset.cupane !== t; }); if (t === 'history') CuHistory.load($('[data-cupane="history"]', el), c); };
    $$('[data-ptab]', el).forEach(b => b.addEventListener('click', () => showTab(b.dataset.ptab)));
    if (S.cuTab === 'history' && $('[data-ptab]', el)) CuHistory.load($('[data-cupane="history"]', el), c);   // v48: rentals + messages card, Message button
    const on = (sel, fn) => $$(sel, el).forEach(b => b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); fn(b, e); }));
    on('[data-edit]', () => Form.customer(c.id));
    on('[data-edit-tab]', b => Form.customer(c.id, { tab: b.dataset.editTab }));
    on('[data-complete]', () => Form.customer(c.id, { focus: c.missing }));
    on('[data-fix]', b => Form.customer(c.id, { focus: [b.dataset.fix] }));
    // v118: a wrong WhatsApp number is corrected on the spot (saved as the WhatsApp number; the mobile stays)
    const fixWa = async open => { const n = await global.PCR.Contact.whatsapp({ number: wa, customerId: c.id, name: c.name, email: c.email, where: 'Customer profile' }); if (n && open) global.PCR.Contact.open(n); };
    on('[data-waopen]', () => (waP.ok ? global.PCR.Contact.open(waP.num) : fixWa(true))); on('[data-wafix]', () => fixWa(false));
    on('[data-add-driver]', () => Form.customer(null, { main: c }));
    on('[data-edit-driver]', b => Form.customer(+b.dataset.editDriver));
    on('[data-remove-driver]', async b => {
      const x = d.drivers.find(y => y.id === +b.dataset.removeDriver);
      if (!(await Modal.confirm(`Remove ${esc(x.name)} as additional driver?`, 'The driver is moved to Archived with the documents and history — nothing is deleted and it can be restored.', 'Remove driver', true))) return;
      try { await API.call('cu_archive', { p_id: x.id, p_archive: true, p_reason: 'Removed as additional driver' }); Toast.ok('Driver removed'); await Data.load(); App.refreshView(); } catch (err) { Toast.err('Not removed', errMsg(err)); }
    });
    on('[data-add-company]', () => Form.pickCompany({ title: `Assign ${esc(c.name)} to a company`, sub: 'The customer keeps the own profile and category.', exclude: new Set(d.companies.map(x => x.id)), okLabel: 'Assign',
      onOk: async co => { try { await API.call('cu_assign', { p_company: co, p_customers: [c.id] }); Toast.ok('Assigned', (S.compById.get(co) || {}).name); await Data.load(); App.refreshView(); } catch (err) { Toast.err('Not assigned', errMsg(err)); return false; } } }));
    on('[data-remove-co]', async b => {
      const co = d.companies.find(x => x.id === +b.dataset.removeCo);
      if (!(await Modal.confirm(`Remove from ${esc(co.name)}?`, 'Only the link is removed; the customer and the company stay.', 'Remove', true))) return;
      try { await API.call('cu_assign', { p_company: co.id, p_customers: [c.id], p_remove: true }); Toast.ok('Removed from the company'); await Data.load('full'); App.refreshView(); } catch (err) { Toast.err('Not removed', errMsg(err)); }
    });
    on('[data-transfer-co]', b => {
      const from = +b.dataset.transferCo;
      Form.pickCompany({ title: `Move ${esc(c.name)} to another company`, sub: `From ${esc((d.companies.find(x => x.id === from) || {}).name)}`, exclude: new Set(d.companies.map(x => x.id)), okLabel: 'Move',
        onOk: async to => { try { await API.call('cu_transfer', { p_customer: c.id, p_from: from, p_to: to }); Toast.ok('Moved', (S.compById.get(to) || {}).name); await Data.load('full'); App.refreshView(); } catch (err) { Toast.err('Not moved', errMsg(err)); return false; } } });
    });
    on('[data-archive]', async () => {
      const restoring = !!c.archived;
      const msg = restoring ? 'The profile comes back into the lists.' : isDriver ? 'The driver is moved to Archived. Nothing is deleted.' : `The customer${d.drivers.length ? ' and ' + U.plural(d.drivers.length, 'additional driver') : ''} move to Archived with documents and history. Nothing is deleted — restore any time.`;
      if (!(await Modal.confirm(restoring ? 'Restore this profile?' : 'Archive this profile?', msg, restoring ? 'Restore' : 'Archive', !restoring))) return;
      try { await API.call('cu_archive', { p_id: c.id, p_archive: !restoring }); Toast.ok(restoring ? 'Restored' : 'Archived'); await Data.load(); if (restoring) App.refreshView(); else location.hash = isDriver ? '#/customer/' + c.driver_of : '#/customers/all'; } catch (err) { Toast.err('Not changed', errMsg(err)); }
    });
  },

  import(el) { Import.render(el); }

};
function timeline(events) {
  if (!events || !events.length) return '<p class="muted small">No history yet.</p>';
  const T = { created: 'green', updated: 'blue', imported: 'teal', archived: 'slate', restored: 'green', assigned: 'violet', removed: 'amber', transferred: 'indigo', driver: 'sky' };
  const LBL = k => k.replace(/_/g, ' ').replace(/^eid/, 'Emirates ID').replace(/^dl /, 'UAE licence ').replace(/^idl/, 'int. licence').replace(/^id2/, 'other ID');
  const val = (k, v) => v == null || v === '' ? '—' : /country|nationality/.test(k) ? C.name(v) : /expiry|issue|dob/.test(k) ? U.fmtDate(v) : String(v);
  return `<div class="timeline">${events.slice(0, 60).map(e => `<div class="tl" style="--t:var(--${T[e.kind] || 'slate'})"><b>${esc(e.summary || e.kind)}</b><small>${esc(U.fmtTS(e.at))}${e.username ? ' · ' + esc(e.username) : ''}</small>
    ${e.changes && Object.keys(e.changes).length ? `<div class="cu-chg">${Object.entries(e.changes).slice(0, 8).map(([k, v]) => `<div><span>${esc(LBL(k))}</span><s>${esc(val(k, v[0]))}</s>${icon('arrow-right')}<b>${esc(val(k, v[1]))}</b></div>`).join('')}</div>` : ''}</div>`).join('')}</div>`;
}

/* ------------------------------ Excel import ------------------------------ */
// what a spreadsheet column can be
const FIELDS = [
  ['caryaati_id', 'Caryaati customer no.', ['customerid', 'customerno', 'customernumber', 'caryaatiid', 'clientid', 'id', 'custid']],
  ['name', 'Customer name', ['name', 'customername', 'fullname', 'customer', 'clientname']],
  ['nationality', 'Nationality', ['nationality', 'nation', 'citizenship']],
  ['residence', 'Country of residence', ['residance', 'residence', 'residencecountry', 'countryofresidence', 'country']],
  ['email', 'Email', ['email', 'emailaddress', 'mail', 'emailid']],
  ['mobile', 'Mobile', ['mobile', 'mobileno', 'mobilenumber', 'phone', 'phoneno', 'telephone', 'contact', 'contactno', 'cell']],
  ['whatsapp', 'WhatsApp', ['whatsapp', 'whatsappno', 'whatsappnumber']],
  ['dob', 'Date of birth', ['dob', 'dateofbirth', 'birthdate', 'birthday']],
  ['address', 'Address', ['address', 'residenceaddress', 'homeaddress']],
  ['doc_type', 'Identity document type', ['documenttype', 'idtype', 'iddocumenttype']],
  ['doc_no', 'Identity document number', ['documentno', 'documentnumber', 'idno', 'idnumber']],
  ['doc_issue', 'Identity document issue date', ['documentissuedate', 'idissuedate']],
  ['doc_expiry', 'Identity document expiry', ['documentexpirydate', 'documentexpiry', 'idexpiry', 'idexpirydate']],
  ['doc_country', 'Identity document issued by', ['documentissueby', 'documentissuedby', 'issuedby', 'issuingcountry', 'documentcountry']],
  ['drv_type', 'Driving document type', ['drivingdocumenttype', 'licencetype', 'licensetype']],
  ['drv_no', 'Driving licence number', ['drivingdocumentno', 'drivingdocumentnumber', 'licenceno', 'licenseno', 'licensenumber', 'licencenumber', 'drivinglicenseno', 'drivinglicenceno']],
  ['drv_issue', 'Driving licence issue date', ['drivingdocumentissuedate', 'licenceissuedate', 'licenseissuedate']],
  ['drv_expiry', 'Driving licence expiry', ['drivingdocumentexpirydate', 'licenceexpiry', 'licenseexpiry', 'licenseexpirydate', 'licenceexpirydate']],
  ['drv_country', 'Driving licence country', ['drivingdocumentissueby', 'licencecountry', 'licensecountry']],
  ['eid_no', 'Emirates ID number', ['emiratesid', 'emiratesidno', 'eid', 'eidno', 'emiratesidnumber']],
  ['eid_expiry', 'Emirates ID expiry', ['emiratesidexpiry', 'eidexpiry', 'emiratesidexpirydate']],
  ['dl_no', 'UAE licence number', ['uaedrivinglicense', 'uaelicence', 'uaelicense', 'uaedrivinglicence']],
  ['dl_expiry', 'UAE licence expiry', ['uaelicenceexpiry', 'uaelicenseexpiry']],
  ['passport_no', 'Passport number', ['passport', 'passportno', 'passportnumber']],
  ['passport_expiry', 'Passport expiry', ['passportexpiry', 'passportexpirydate']],
  ['idl_no', 'International licence number', ['internationallicense', 'internationallicence', 'idl', 'idp', 'internationaldrivingpermit']],
  ['idl_expiry', 'International licence expiry', ['internationallicenseexpiry', 'internationallicenceexpiry', 'idlexpiry']],
  ['notes', 'Notes', ['notes', 'remarks', 'comment', 'comments']]
];
const FIELD_LABEL = Object.fromEntries(FIELDS.map(f => [f[0], f[1]]));
const hkey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const IMP_ST = {
  new: ['New', 'green'], dup: ['Duplicate', 'rose'], maybe: ['Possible duplicate', 'amber'], repeat: ['Repeated in file', 'slate'], invalid: ['Cannot import', 'rose']
};
const RES_ST = { created: ['Created', 'green'], updated: ['Filled in', 'blue'], unchanged: ['Nothing new', 'slate'], skipped: ['Skipped', 'slate'], duplicate: ['Duplicate', 'amber'], failed: ['Failed', 'rose'] };

/** text / Excel cell → yyyy-mm-dd (or null). 1970-01-01 and 1900-01-01 are "no date" placeholders. */
function parseDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  let s = String(v).trim(); if (!s) return null;
  let y, m, d, r;
  if ((r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) { [d, m, y] = [+r[1], +r[2], +r[3]]; if (m > 12 && d <= 12) [d, m] = [m, d]; }
  else if ((r = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,})[-\s/,]+(\d{2,4})/))) { const mi = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(r[2].slice(0, 3).toLowerCase()); if (mi < 0) return undefined; [d, m, y] = [+r[1], mi / 3 + 1, +r[3] < 100 ? 2000 + +r[3] : +r[3]]; }
  else if (/^\d{5}(\.\d+)?$/.test(s)) { const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000); return dt.toISOString().slice(0, 10); }
  else return undefined;
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (iso === '1970-01-01' || y < 1901 || y > 2100) return null;
  return iso;
}
/** phone text → { cc, no } or { raw } */
function parsePhone(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  if (/e\+?\d/i.test(s)) return { raw: s, bad: 'shown in Excel number format (e.g. 9.66E+11) — the number is lost' };
  let dg = s.replace(/\D/g, '');
  if (!dg) return { raw: s, bad: 'no digits' };
  if (/^\+/.test(s)) { /* already international */ }
  else if (/^00/.test(dg)) dg = dg.slice(2);
  else if (/^0?5\d{8}$/.test(dg)) dg = '971' + dg.replace(/^0/, '');
  else if (/^0\d{8,9}$/.test(dg)) dg = '971' + dg.slice(1);   // UAE landline
  if (/^9710\d{8,9}$/.test(dg)) dg = '971' + dg.slice(4);
  const sp = C.splitDial(dg);
  if (!sp || sp.no.length < 5 || sp.no.length > 14) return { raw: s, bad: 'not a phone number' };
  if (sp.cc !== '971' && sp.no.startsWith('0')) sp.no = sp.no.replace(/^0+/, '');
  return { cc: sp.cc, no: sp.no };
}
const normDoc = v => String(v == null ? '' : v).trim().replace(/\s+/g, '').toUpperCase();
const firstTok = n => String(n || '').trim().toLowerCase().split(/\s+/)[0] || '';
const nameToks = n => new Set(String(n || '').toLowerCase().replace(/[^a-z؀-ۿ\s]/g, ' ').split(/\s+/).filter(t => t.length > 1));
const shareTok = (a, b) => { const A = nameToks(a); for (const t of nameToks(b)) if (A.has(t)) return true; return false; };

/** same rules as the database: which required items are missing */
function missingOf(d) {
  const miss = [];
  if (!d.name) miss.push('name');
  if (!d.mobile_no) miss.push('mobile');
  if (!d.nationality) miss.push('nationality');
  if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) miss.push('email_invalid');
  const dr = docRules(d, d.doc_type), k = dr.k; miss.push(...dr.miss);
  return { miss, cat: k || '' };
}

const Import = {
  render(el) {
    this.el = el;
    const st = S.imp;
    if (!st) return this.step1();
    if (st.step === 'map') return this.step2();
    if (st.step === 'review') return this.step3();
    if (st.step === 'run') return this.step4();
    if (st.step === 'done') return this.step5();
    this.step1();
  },
  steps(n) {
    const L = ['Upload', 'Match columns', 'Review', 'Import', 'Summary'];
    return `<div class="cu-steps">${L.map((l, i) => `<div class="cu-step ${i + 1 < n ? 'done' : i + 1 === n ? 'on' : ''}"><i>${i + 1 < n ? icon('check') : i + 1}</i><span>${l}</span></div>`).join('<span class="cu-step-l"></span>')}</div>`;
  },
  step1() {
    S.imp = null;
    this.el.innerHTML = PCRAed.mark(`${this.steps(1)}
      <div class="card cu-imp">
        <label class="dropzone cu-drop" id="impDrop"><input type="file" id="impFile" accept=".xls,.xlsx,.csv,.tsv,.txt" hidden>
          <div class="dz-ico">${icon('upload')}</div><b>Drop the Excel file here, or click to choose</b>
          <small>Caryaati <b>CustomerData</b> export, or any .xlsx / .xls / .csv list of customers · first row = column names</small></label>
        <div class="cu-imp-rules">
          <div>${icon('shield')}<span><b>Nothing is saved until you confirm.</b> Every row is checked first; you see what will be created and what is missing.</span></div>
          <div>${icon('people')}<span><b>No duplicates.</b> Rows are compared with the Customers Base by Caryaati number, Emirates ID, passport, licence number, mobile and email.</span></div>
          <div>${icon('lock')}<span><b>Existing data is never overwritten.</b> For a customer already on file you can skip the row or only fill in fields that are still empty.</span></div>
          <div>${icon('alert')}<span><b>Incomplete rows are still imported</b> and marked incomplete, so you can finish them later under <a href="#/incomplete">Incomplete profiles</a>.</span></div>
        </div>
      </div>
      <div class="mt" data-si-strip="customers,contracts"></div>`);
    if (PCR.Shared) PCR.Shared.strip($('[data-si-strip]', this.el), ['customers', 'contracts']);
    const inp = $('#impFile', this.el), dz = $('#impDrop', this.el);
    inp.addEventListener('change', () => inp.files[0] && this.read(inp.files[0]));
    ['dragover', 'dragenter'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) this.read(f); });
  },
  async read(file) {
    const dz = $('#impDrop', this.el); if (dz) dz.classList.add('busy');
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let table;
      const isOle = buf[0] === 0xD0 && buf[1] === 0xCF, isZip = buf[0] === 0x50 && buf[1] === 0x4B;
      if (isOle || isZip) {
        await Libs.load('xlsx');
        const wb = XLSX.read(buf, { type: 'array', cellDates: true, raw: false });
        const ws = wb.Sheets[wb.SheetNames[0]];
        table = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', dateNF: 'yyyy-mm-dd' });
      } else {
        // many "xls" exports (Caryaati's included) are really tab-separated text: read it as text so numbers stay exactly as written
        let text = new TextDecoder('utf-8').decode(buf);
        if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
        text = text.replace(/^﻿/, '');
        const first = text.split(/\r?\n/, 1)[0];
        const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
        table = parseDelimited(text, delim);
      }
      table = table.filter(r => r && r.some(x => String(x).trim() !== ''));
      if (table.length < 2) throw new Error('The file has no data rows.');
      const headers = table[0].map((h, i) => String(h || '').trim() || 'Column ' + (i + 1));
      const map = {};
      headers.forEach((h, i) => { const k = hkey(h); const f = FIELDS.find(x => x[2].includes(k)); if (f && !Object.values(map).includes(f[0])) map[i] = f[0]; });
      S.imp = { step: 'map', src: file, file: file.name, headers, rows: table.slice(1), map };
      this.step2();
    } catch (e) { if (dz) dz.classList.remove('busy'); this.readError = e.message; Toast.err('Could not read the file', e.message); }
  },
  /** v125: the CustomerData file came from another section — the same steps, with the choices the Review page starts with:
   *  new customers are created, customers on file and possible duplicates are left as they are */
  async auto(file, say) {
    if (!canC('import')) throw new Error('no permission to import customers');
    await Data.load(false);                                               // the newest list, so nobody is created twice
    if (S.missingSql || S.loadError || S.partial || !S.rows) throw new Error(S.loadError || 'the customer list could not be loaded');
    this.el = document.createElement('div'); S.imp = null; this.readError = null; say('reading the file…');
    await this.read(file); const st = S.imp; if (!st) throw new Error(this.readError || 'the file could not be read');
    const m = new Set(Object.values(st.map)); if (!m.has('name') || !m.has('caryaati_id')) throw new Error('this is not the CustomerData file');
    say(`checking ${U.int(st.rows.length)} rows…`); await U.sleep(30); this.analyse(); const c = this.counts();
    const t = setInterval(() => { const x = $('#runTxt', this.el); if (x) say(`importing ${x.textContent}`); }, 300);
    try { if (c.send || c.licfix) await this.step4(); } finally { clearInterval(t); }
    const n = { created: 0, failed: 0 }; if (st.results) st.results.forEach(r => { if (r.status in n) n[r.status]++; });
    if (n.failed) throw new Error(`${U.int(n.failed)} of ${U.int(c.send)} new customers could not be saved — upload the file there to see why`);
    return { rows: st.rows.length, check: c.maybe > 0, text: `${n.created ? U.plural(n.created, 'new customer') : 'No new customers'} · ${U.int(c.dup)} on file, unchanged${c.maybe ? ` · ${U.int(c.maybe)} possible duplicates to decide` : ''}${st.lic && st.lic.moved ? ` · ${U.int(st.lic.moved)} licences moved` : ''}` };
  },
  step2() {
    const st = S.imp;
    const sample = i => st.rows.slice(0, 40).map(r => String(r[i] == null ? '' : r[i]).trim()).filter(Boolean).slice(0, 3);
    const mapped = new Set(Object.values(st.map));
    this.el.innerHTML = PCRAed.mark(`${this.steps(2)}
      <div class="card"><div class="card-head"><div><h3>Match the columns</h3><p><b>${esc(st.file)}</b> · ${U.int(st.rows.length)} rows · ${st.headers.length} columns. The columns were matched automatically — check them and change any that are wrong.</p></div><span class="spacer"></span>
        <button class="btn btn-ghost" data-back>${icon('x')}Choose another file</button></div>
        <div class="card-body"><div class="cu-map">${st.headers.map((h, i) => `<div class="cu-map-r ${st.map[i] ? 'on' : ''}">
          <div class="cu-map-src"><b>${esc(h)}</b><small class="muted">${sample(i).map(esc).join(' · ') || 'empty'}</small></div>${icon('arrow-right')}
          <select class="select" data-col="${i}"><option value="">— Don't import —</option>${FIELDS.map(f => `<option value="${f[0]}" ${st.map[i] === f[0] ? 'selected' : ''}>${f[1]}</option>`).join('')}</select></div>`).join('')}</div>
          ${!mapped.has('name') ? `<div class="notice rose mt">${icon('alert')}<span>Choose which column holds the <b>customer name</b> — it is required.</span></div>` : ''}
          <p class="muted small mt">The identity and driving document columns are read by their type: <b>Emirates ID</b> and <b>UAE driving licence</b> make a UAE resident; <b>passport</b> and <b>home-country / international licence</b> make a tourist. Phone numbers like 0501234567 are read as UAE numbers.</p>
        </div>
        <div class="card-foot"><span class="spacer"></span><button class="btn btn-primary" data-next ${mapped.has('name') ? '' : 'disabled'}>${icon('check')}Check the rows</button></div></div>`);
    $$('[data-col]', this.el).forEach(s => s.addEventListener('change', () => {
      const i = s.dataset.col;
      if (s.value) Object.keys(st.map).forEach(k => { if (st.map[k] === s.value && k !== i) delete st.map[k]; });
      if (s.value) st.map[i] = s.value; else delete st.map[i];
      this.step2();
    }));
    $('[data-back]', this.el).addEventListener('click', () => { S.imp = null; this.step1(); });
    $('[data-next]', this.el).addEventListener('click', () => { const b = $('[data-next]', this.el); b.disabled = true; b.innerHTML = PCRAed.mark(icon('refresh') + 'Checking…'); setTimeout(() => { this.analyse(); st.step = 'review'; this.step3(); }, 30); });
  },
  /** turn every row into customer data, list problems, find duplicates */
  analyse() {
    const st = S.imp;
    const idx = Object.fromEntries(Object.entries(st.map).map(([i, f]) => [f, +i]));
    const get = (r, f) => idx[f] == null ? '' : String(r[idx[f]] == null ? '' : r[idx[f]]).trim();
    // what is already in the Customers Base (main customers)
    const ex = { car: new Map(), eid: new Map(), pp: new Map(), dl: new Map(), idl: new Map(), mob: new Map(), mail: new Map() };
    const addTo = (m, k, c) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(c); };
    Data.mains().forEach(c => {
      if (c.caryaati_id) ex.car.set(String(c.caryaati_id), c);
      if (c.eid_no && eidOk(c.eid_no)) ex.eid.set(c.eid_no.replace(/\D/g, ''), c);
      addTo(ex.pp, normDoc(c.passport_no), c); addTo(ex.dl, normDoc(c.dl_no), c); addTo(ex.idl, normDoc(c.idl_no), c);
      addTo(ex.mob, c.mobile, c); addTo(ex.mail, (c.email || '').toLowerCase(), c);
    });
    const seen = new Map();   // strong identifiers seen earlier in the file
    const items = [];
    st.rows.forEach((r, n) => {
      const issues = [], d = {};
      const it = { ref: String(n + 2), line: n + 2, issues, d, src: r };
      d.name = get(r, 'name').replace(/\s+/g, ' ');
      const car = get(r, 'caryaati_id').replace(/\.0+$/, '');
      if (car && /^\d{1,12}$/.test(car)) d.caryaati_id = +car; else if (car) issues.push('Caryaati no. is not a number: ' + car);
      const em = get(r, 'email').toLowerCase().replace(/\s/g, '');
      if (em) { d.email = em; if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) issues.push('Email not valid: ' + em); }
      const ph = parsePhone(get(r, 'mobile'));
      if (ph) { if (ph.raw) { d.mobile_raw = ph.raw; issues.push(`Mobile ${ph.raw}: ${ph.bad}`); } else { d.mobile_cc = ph.cc; d.mobile_no = ph.no; } }
      const wa = parsePhone(get(r, 'whatsapp'));
      if (wa && !wa.raw && (wa.cc + wa.no) !== ((d.mobile_cc || '') + (d.mobile_no || ''))) { d.whatsapp_same = false; d.whatsapp_cc = wa.cc; d.whatsapp_no = wa.no; }
      const ctry = (f, label) => { const t = get(r, f); if (!t) return null; const c = C.find(t); if (!c) issues.push(`${label} not recognised: ${t}`); return c; };
      d.nationality = ctry('nationality', 'Nationality');
      d.residence_country = ctry('residence', 'Country of residence');
      const date = (f, label) => { const t = get(r, f); if (!t) return null; const v = parseDate(t); if (v === undefined) { issues.push(`${label} not a date: ${t}`); return null; } return v; };
      d.dob = date('dob', 'Date of birth');
      if (d.dob && (d.dob > today() || d.dob < '1915-01-01')) { issues.push('Date of birth not believable: ' + d.dob); d.dob = null; }
      d.address = get(r, 'address') || null; d.notes = get(r, 'notes') || null;
      // identity document by type
      const dt = get(r, 'doc_type'), dno = get(r, 'doc_no'), dexp = date('doc_expiry', 'Document expiry'), diss = date('doc_issue', 'Document issue date');
      const dctyRaw = get(r, 'doc_country'); const dcty = dctyRaw ? C.find(dctyRaw) : null;
      if (dno) {
        const t = dt.toLowerCase();
        if (/emirates|^eid$|\buae id/.test(t) || (!t && /^784\d{11,12}$/.test(dno.replace(/\D/g, '')))) {
          const dg = dno.replace(/\D/g, '');
          d.eid_no = dg.length === 15 ? fmtEidTyping(dg) : dno; d.eid_expiry = dexp; d.eid_issue = diss; d.eid_country = 'AE';
          if (!eidOk(dg)) issues.push(`Emirates ID ${dno} is not valid (${dg.length} digits)`);
        } else if (/passport|travel/.test(t) || !t) {
          d.passport_no = normDoc(dno); d.passport_expiry = dexp; d.passport_issue = diss; d.passport_country = dcty || d.nationality || null;
          d.passport_type = /diplomat/.test(t) ? 'Diplomatic passport' : /political|official|service/.test(t) ? 'Official / service passport' : /\bun\b|united nations/.test(t) ? 'UN passport' : /travel/.test(t) ? 'Travel document' : null;
          if (!t) issues.push('Document type empty — read as passport');
        } else {
          d.id2_no = normDoc(dno); d.id2_expiry = dexp; d.id2_country = dcty || null;
          d.id2_type = /gcc/.test(t) ? 'GCC ID card' : /visa/.test(t) ? 'Visit visa' : /national/.test(t) ? 'National ID card' : 'Other';
          if (d.id2_type === 'Other') issues.push('Unusual identity document type: ' + dt);
        }
      }
      // driving document by type
      const vt = get(r, 'drv_type'), vno = get(r, 'drv_no'), vexp = date('drv_expiry', 'Licence expiry'), viss = date('drv_issue', 'Licence issue date');
      const vctyRaw = get(r, 'drv_country'); const vcty = vctyRaw ? C.find(vctyRaw) : null;
      // v111: where the licence was issued — the driving document type AND the "issued by" country (identity document /
      // licence) together. They agree → filed there. They disagree (e.g. "UAE Driving License" issued by UK) → filed by the
      // likelier reading (an Emirates ID → UAE licence, a passport → home-country licence) and asked in the Missing tab.
      const issRaw = vctyRaw || dctyRaw || '', iss = issRaw ? (/^(uae|u\.a\.e|dub[ai]{2}|dubai|abu ?dhabi|sharjah|ajman|fujairah|ras al khaimah|rak|umm al quwain|united arab emirates|emirates)$/i.test(issRaw.trim()) ? 'AE' : C.find(issRaw)) : null;
      if (vno) {
        const t = vt.toLowerCase(), uaeT = /uae|emirates/.test(t) && !/^emirates id$/.test(t), homeT = /home|country/.test(t), hasEid = !!d.eid_no;
        // where the customer lives settles most of it: living abroad without an Emirates ID = a tourist
        const res = d.residence_country || null, abroad = !!res && res !== 'AE';
        let toUae = uaeT, ask = '';
        const why = `ask: Caryaati says "${vt}"${issRaw ? `, issued by ${issRaw}` : ''}${res ? `, lives in ${C.name(res)}` : ''}${hasEid ? ', has an Emirates ID' : ''}`;
        if (uaeT && abroad && !hasEid) toUae = false;                                   // tourist: home-country licence
        else if (uaeT && abroad && hasEid) { toUae = true; ask = why; }                   // Emirates ID but lives abroad
        else if (uaeT && iss && iss !== 'AE' && !res && !hasEid) { toUae = false; ask = why; }
        else if (homeT && iss === 'AE' && d.nationality === 'AE') toUae = true;          // an Emirati's home country is the UAE
        else if (homeT && iss === 'AE' && abroad) toUae = false;
        else if (homeT && iss === 'AE') { toUae = hasEid; ask = why; }
        it.lic = { want: toUae ? 'dl' : 'idl', check: ask || null, no: normDoc(vno), country: !toUae && iss && iss !== 'AE' ? iss : abroad ? res : (d.nationality || null), type: 'Home country licence' };
        if (ask) { it.licAsk = ask.slice(5); issues.push(`Licence country unclear (${vt} · issued by ${issRaw}) — filed as ${toUae ? 'UAE licence' : 'home-country licence'}, asked in Missing`); }
        if (toUae) { d.dl_no = normDoc(vno); d.dl_expiry = vexp; d.dl_issue = viss; d.dl_country = 'AE'; }
        else {
          d.idl_no = normDoc(vno); d.idl_expiry = vexp; d.idl_issue = viss;
          const gcc = C.find(vt);
          if (/international|idp|permit/.test(t)) { d.idl_type = 'International Driving Permit'; d.idl_country = vcty || null; }
          else if (gcc && ['QA', 'SA', 'KW', 'BH', 'OM'].includes(gcc)) { d.idl_type = 'GCC licence'; d.idl_country = gcc; }
          else if (/home|country|uae|emirates/.test(t) || !t) { d.idl_type = 'Home country licence'; d.idl_country = vcty || (iss && iss !== 'AE' ? iss : null) || (d.residence_country && d.residence_country !== 'AE' ? d.residence_country : null) || d.nationality || null; }
          else { d.idl_type = 'Home country licence'; d.idl_country = vcty || d.nationality || null; issues.push('Unusual driving document type: ' + vt + ' — read as international licence'); }
        }
      }
      // direct document columns (other spreadsheets)
      const dir = (f, k, isDate) => { if (idx[f] == null || d[k]) return; const v = isDate ? date(f, FIELD_LABEL[f]) : get(r, f); if (v) d[k] = k === 'eid_no' ? (eidOk(v) ? fmtEidTyping(v) : v) : isDate ? v : normDoc(v); };
      dir('eid_no', 'eid_no'); dir('eid_expiry', 'eid_expiry', true); dir('dl_no', 'dl_no'); dir('dl_expiry', 'dl_expiry', true);
      dir('passport_no', 'passport_no'); dir('passport_expiry', 'passport_expiry', true); dir('idl_no', 'idl_no'); dir('idl_expiry', 'idl_expiry', true);
      if (d.eid_no && !d.eid_country) d.eid_country = 'AE'; if (d.dl_no && !d.dl_country) d.dl_country = 'AE';
      Object.keys(d).forEach(k => { if (d[k] === '' || d[k] === undefined) d[k] = null; });
      const mc = missingOf(d); it.miss = mc.miss; it.cat = mc.cat;
      ['eid', 'dl', 'passport', 'idl'].forEach(k => { if (d[k + '_expiry'] && docState(d[k + '_expiry']).s === 'expired') it.expired = (it.expired || 0) + 1; });
      // status
      if (!d.name) { it.status = 'invalid'; it.reason = 'No customer name'; items.push(it); return; }
      const keys = [];
      if (d.caryaati_id) keys.push('car:' + d.caryaati_id);
      if (d.eid_no && eidOk(d.eid_no)) keys.push('eid:' + d.eid_no.replace(/\D/g, ''));
      if (d.passport_no && d.passport_no.length >= 5) keys.push('pp:' + d.passport_no);
      if (d.dl_no && d.dl_no.length >= 4) keys.push('dl:' + d.dl_no + ':' + firstTok(d.name));
      if (d.mobile_no) keys.push('mob:' + d.mobile_cc + d.mobile_no + ':' + firstTok(d.name));
      if (d.email) keys.push('mail:' + d.email + ':' + firstTok(d.name));
      // 1) the same person already in the Customers Base?
      let m = null, why = '';
      if (d.caryaati_id && ex.car.has(String(d.caryaati_id))) { m = ex.car.get(String(d.caryaati_id)); why = 'same Caryaati no.'; }
      else if (d.eid_no && eidOk(d.eid_no) && ex.eid.has(d.eid_no.replace(/\D/g, ''))) { m = ex.eid.get(d.eid_no.replace(/\D/g, '')); why = 'same Emirates ID'; }
      else {
        const byDoc = (map, v, label) => { if (m || !v || v.length < 4) return; const hit = (map.get(v) || []).find(c => shareTok(c.name, d.name)); if (hit) { m = hit; why = 'same ' + label + ' and name'; } };
        byDoc(ex.pp, d.passport_no, 'passport'); byDoc(ex.dl, d.dl_no, 'licence'); byDoc(ex.idl, d.idl_no, 'licence');
      }
      if (m) { it.status = 'dup'; it.match = m; it.why = why; it.decision = 'skip'; }
      else {
        // 2) earlier row in this file
        const prev = keys.map(k => seen.get(k)).find(Boolean);
        if (prev) { it.status = 'repeat'; it.why = `same ${({ car: 'Caryaati no.', eid: 'Emirates ID', pp: 'passport', dl: 'licence and first name', mob: 'mobile and first name', mail: 'email and first name' })[prev.k.split(':')[0]]} as row ${prev.it.line}`; it.prev = prev.it; it.decision = 'skip'; }
        else {
          // 3) possible duplicate: same mobile or email + same first name
          const fn = firstTok(d.name);
          const mob = d.mobile_no ? d.mobile_cc + d.mobile_no : '';
          const pm = (mob && (ex.mob.get(mob) || []).find(c => firstTok(c.name) === fn)) || (d.email && (ex.mail.get(d.email) || []).find(c => firstTok(c.name) === fn));
          if (pm) { it.status = 'maybe'; it.match = pm; it.why = (mob && pm.mobile === mob ? 'same mobile' : 'same email') + ' and first name'; it.decision = 'skip'; }
          else it.status = 'new';
        }
      }
      keys.forEach(k => { if (!seen.has(k)) seen.set(k, { k, it }); });
      items.push(it);
    });
    st.items = items;
    st.filter = 'all';
  },
  counts() {
    const c = { all: 0, new: 0, dup: 0, maybe: 0, repeat: 0, invalid: 0, incomplete: 0, issues: 0, send: 0 };
    S.imp.items.forEach(it => { c.all++; c[it.status]++; if (it.miss.length && this.willSend(it)) c.incomplete++; if (it.issues.length) c.issues++; if (this.willSend(it)) c.send++; if (this.licFix(it)) c.licfix = (c.licfix || 0) + 1; });
    return c;
  },
  // v111: a customer already in the base whose licence is filed in the wrong place (UAE ↔ home country) or is unclear
  licFix(it) {
    const m = it.match, l = it.lic; if (!m || !l || !l.no || (it.status !== 'dup' && it.status !== 'maybe')) return false;
    const nd = v => normDoc(v || '');
    return (l.want === 'idl' && nd(m.dl_no) === l.no && !m.idl_no) || (l.want === 'dl' && nd(m.idl_no) === l.no && !m.dl_no) || !!(l.check && (nd(m.dl_no) === l.no || nd(m.idl_no) === l.no));
  },
  willSend: it => it.status === 'new' || ((it.status === 'dup' || it.status === 'maybe') && it.decision !== 'skip'),
  step3() {
    const st = S.imp, c = this.counts();
    const chip = (k, l, n, tone) => `<button class="fchip ${st.filter === k ? 'active' : ''}" data-flt="${k}">${tone ? `<span class="dot t-${tone}"></span>` : ''}${l}<i>${U.int(n)}</i></button>`;
    this.el.innerHTML = PCRAed.mark(`${this.steps(3)}
      <div class="kpis cu-kpis cu-imp-k">
        ${[['new', 'New customers', c.new, 't-green', 'user-plus', 'will be created'], ['dup', 'Already on file', c.dup, 't-rose', 'people', 'skip or fill empty fields'], ['maybe', 'Possible duplicates', c.maybe, 't-amber', 'alert', 'same mobile / email + first name'],
           ['repeat', 'Repeated in the file', c.repeat, 't-slate', 'copy', 'skipped — first row is used'], ['invalid', 'Cannot import', c.invalid, 't-rose', 'x', 'no customer name'], ['incomplete', 'Will be incomplete', c.incomplete, 't-blue', 'info', 'imported, marked incomplete']]
          .map(([k, l, n, t, ic, s]) => `<div class="card kpi ${t} click" data-flt="${k}"><div class="kpi-top"><span class="kpi-ico">${icon(ic)}</span><span class="kpi-label">${l}</span></div><div class="kpi-value">${U.int(n)}</div><div class="kpi-sub">${s}</div></div>`).join('')}
      </div>
      <div class="filters cu-imp-bar">
        <div class="filter-chips">${chip('all', 'All rows', c.all)}${chip('new', 'New', c.new, 'green')}${chip('dup', 'Duplicates', c.dup, 'rose')}${chip('maybe', 'Possible duplicates', c.maybe, 'amber')}${chip('repeat', 'Repeated', c.repeat, 'slate')}${chip('invalid', 'Cannot import', c.invalid, 'rose')}${chip('incomplete', 'Incomplete', c.incomplete, 'blue')}${chip('issues', 'With warnings', c.issues, 'amber')}</div>
        <span class="spacer"></span>
        ${c.dup + c.maybe ? `<div class="dd" data-dd><button class="btn btn-sm">${icon('layers')}All duplicates…${icon('chevron')}</button><div class="dd-menu">
          <button data-bulk="dup:skip">Duplicates → Skip</button><button data-bulk="dup:fill">Duplicates → Fill empty fields</button><hr>
          <button data-bulk="maybe:skip">Possible duplicates → Skip</button><button data-bulk="maybe:fill">Possible duplicates → Fill empty fields</button><button data-bulk="maybe:create">Possible duplicates → Create as new</button></div></div>` : ''}
      </div>
      <div id="impTable"></div>
      <div id="impShared"></div>
      <div class="card cu-imp-go"><div class="grow"><b id="impSendN">${U.int(c.send)} rows will be sent</b><small class="muted">${U.int(c.new)} new · ${U.int(c.send - c.new)} existing customers to fill in · ${U.int(c.all - c.send)} skipped. Existing information is never overwritten.</small></div>
        <button class="btn btn-ghost" data-back>${icon('arrow-right')}Columns</button><button class="btn" data-report>${icon('xls')}Check report</button>
        <button class="btn btn-primary" data-go ${c.send || c.licfix ? '' : 'disabled'}>${icon('upload')}Import ${U.int(c.send)} rows${c.licfix ? ` · check ${U.int(c.licfix)} licences` : ''}</button></div>`);
    const dec = it => {
      if (it.status === 'dup') return `<select class="select sm" data-dec="${it.ref}"><option value="skip" ${it.decision === 'skip' ? 'selected' : ''}>Skip</option><option value="fill" ${it.decision === 'fill' ? 'selected' : ''}>Fill empty fields</option></select>`;
      if (it.status === 'maybe') return `<select class="select sm" data-dec="${it.ref}"><option value="skip" ${it.decision === 'skip' ? 'selected' : ''}>Skip</option><option value="fill" ${it.decision === 'fill' ? 'selected' : ''}>Fill empty fields</option><option value="create" ${it.decision === 'create' ? 'selected' : ''}>Create as new</option></select>`;
      return it.status === 'new' ? '<span class="muted small">Create</span>' : '<span class="muted small">Skip</span>';
    };
    const t = new DataTable($('#impTable', this.el), {
      title: 'Import check', exportName: 'import_check', rowKey: it => it.ref, pageSize: 50, psKey: 'cu_imp_ps', canExport: false, search: true,
      columns: [
        { key: 'line', label: 'Row', numeric: true, html: it => `<span class="muted mono">${it.line}</span>` },
        { key: 'name', label: 'Customer', html: it => `<b>${esc(it.d.name || '—')}</b>${it.d.caryaati_id ? `<span class="cell-sub">Caryaati #${it.d.caryaati_id}</span>` : ''}`, get: it => it.d.name + ' ' + (it.d.caryaati_id || '') + ' ' + (it.d.email || '') + ' ' + (it.d.eid_no || '') + ' ' + (it.d.passport_no || '') + ' ' + (it.d.mobile_no || '') },
        { key: 'status', label: 'Check', html: it => `<span class="chip sm t-${IMP_ST[it.status][1]}">${IMP_ST[it.status][0]}</span>${it.match ? `<span class="cell-sub"><a href="#/customer/${it.match.id}" target="_blank" class="cu-link">${esc(it.match.name)}</a> · ${esc(it.why)}</span>` : it.why ? `<span class="cell-sub">${esc(it.why)}</span>` : it.reason ? `<span class="cell-sub">${esc(it.reason)}</span>` : ''}`, get: it => IMP_ST[it.status][0] },
        { key: 'cat', label: 'Category', html: it => it.cat ? `<span class="chip sm t-${CAT[it.cat].tone}">${CAT[it.cat].short}</span>` : '<span class="chip sm t-slate">Unclassified</span>', get: it => it.cat },
        { key: 'mobile', label: 'Mobile', html: it => it.d.mobile_no ? `<span class="mono small nowrap">${esc(phoneText(it.d.mobile_cc + it.d.mobile_no))}</span>` : it.d.mobile_raw ? `<span class="chip sm t-amber">${esc(it.d.mobile_raw)}</span>` : '<span class="muted">—</span>' },
        { key: 'nat', label: 'Nationality', html: it => countryCell(it.d.nationality), get: it => C.name(it.d.nationality) },
        { key: 'docs', label: 'Documents', html: it => [it.d.eid_no && `EID <span class="mono">${esc(it.d.eid_no)}</span>`, it.d.dl_no && `UAE DL <span class="mono">${esc(it.d.dl_no)}</span>`, it.d.passport_no && `PP <span class="mono">${esc(it.d.passport_no)}</span>`, it.d.idl_no && `Int. DL <span class="mono">${esc(it.d.idl_no)}</span>`, it.d.id2_no && `${esc(it.d.id2_type)} <span class="mono">${esc(it.d.id2_no)}</span>`].filter(Boolean).map(x => `<div class="small nowrap">${x}</div>`).join('') + (it.expired ? `<span class="chip sm t-rose">${it.expired} expired</span>` : '') || '<span class="muted">—</span>' },
        { key: 'miss', label: 'Missing / warnings', html: it => `${it.miss.length && it.status !== 'invalid' ? `<div class="cu-misschips">${it.miss.map(k => `<span class="chip sm plain t-amber">${esc((MISSING[k] || [k])[0])}</span>`).join('')}</div>` : it.status !== 'invalid' ? '<span class="chip sm plain t-green">Complete</span>' : ''}${it.issues.map(x => `<div class="cu-warn">${icon('alert')}${esc(x)}</div>`).join('')}`, get: it => it.miss.map(k => (MISSING[k] || [k])[0]).concat(it.issues).join('; '), sortGet: it => it.miss.length + it.issues.length },
        { key: 'dec', label: 'Action', sortable: false, html: dec }]
    });
    const filtered = () => st.items.filter(it => st.filter === 'all' ? true : st.filter === 'incomplete' ? it.miss.length && this.willSend(it) : st.filter === 'issues' ? it.issues.length : it.status === st.filter);
    t.setRows(filtered());
    // v125: the same file is used by the Deposit Waiver too
    if (PCR.Shared && !PCR.EMBED && st.src && PCR.Shared.kindOf(st.headers) === 'customers') { if (!st.shared || !st.sharedEl) { st.sharedEl = document.createElement('div'); st.shared = PCR.Shared.box(st.sharedEl, { kind: 'customers', file: st.src, from: 'cu' }); } $('#impShared', this.el).appendChild(st.sharedEl); }
    const upd = () => { const n = this.counts(); $('#impSendN', this.el).textContent = `${U.int(n.send)} rows will be sent`; const g = $('[data-go]', this.el); g.disabled = !n.send && !n.licfix; g.innerHTML = PCRAed.mark(`${icon('upload')}Import ${U.int(n.send)} rows${n.licfix ? ` · check ${U.int(n.licfix)} licences` : ''}`); };
    $('#impTable', this.el).addEventListener('change', e => { const s = e.target.closest('[data-dec]'); if (!s) return; const it = st.items.find(x => x.ref === s.dataset.dec); it.decision = s.value; upd(); });
    $$('[data-flt]', this.el).forEach(b => b.addEventListener('click', () => { st.filter = b.dataset.flt; $$('.fchip[data-flt]', this.el).forEach(x => x.classList.toggle('active', x.dataset.flt === st.filter)); t.page = 1; t.setRows(filtered()); }));
    $$('[data-bulk]', this.el).forEach(b => b.addEventListener('click', () => { const [k, v] = b.dataset.bulk.split(':'); st.items.forEach(it => { if (it.status === k) it.decision = v; }); $$('.dd.open', this.el).forEach(x => x.classList.remove('open')); t.render(); upd(); Toast.ok('Updated', `${IMP_ST[k][0]}: ${v === 'fill' ? 'fill empty fields' : v}`); }));
    const dd = $('[data-dd]', this.el); if (dd) $('.btn', dd).addEventListener('click', e => { e.stopPropagation(); dd.classList.toggle('open'); });
    $('[data-back]', this.el).addEventListener('click', () => { st.step = 'map'; this.step2(); });
    $('[data-report]', this.el).addEventListener('click', () => this.report(false));
    $('[data-go]', this.el).addEventListener('click', async () => {
      const n = this.counts();
      if (!(await Modal.confirm(`Import ${U.int(n.send)} rows?`, `${U.int(n.new + st.items.filter(it => it.status === 'maybe' && it.decision === 'create').length)} new customer profiles will be created and ${U.int(st.items.filter(it => (it.status === 'dup' || it.status === 'maybe') && it.decision === 'fill').length)} existing ones get their empty fields filled in. Nothing existing is overwritten.`, 'Import now'))) return;
      st.step = 'run'; this.step4();
    });
  },
  async step4() {
    const st = S.imp;
    const send = st.items.filter(it => this.willSend(it));
    st.results = new Map();
    this.el.innerHTML = PCRAed.mark(`${this.steps(4)}<div class="card cu-run"><div class="dz-ico">${icon('upload')}</div><h3>Importing…</h3><p class="muted" id="runTxt">0 of ${U.int(send.length)}</p>
      <div class="progress lg"><span id="runBar" style="width:0%"></span></div><p class="muted small mt">Keep this page open until it finishes.</p></div>`);
    const B = 300;
    for (let i = 0; i < send.length; i += B) {
      const chunk = send.slice(i, i + B);
      const payload = chunk.map(it => it.status === 'new' || it.decision === 'create' ? { ref: it.ref, action: 'create', data: it.d } : { ref: it.ref, action: 'update', id: it.match.id, data: it.d });
      let res = null, tries = 0;
      while (!res && tries < 3) {
        try { res = await API.call('cu_import', { p_rows: payload, p_file: st.file }); }
        catch (e) { tries++; if (tries >= 3) { res = chunk.map(it => ({ ref: it.ref, status: 'failed', error: errMsg(e) })); } else await new Promise(r => setTimeout(r, 1200 * tries)); }
      }
      res.forEach(r => st.results.set(r.ref, r));
      const done = Math.min(send.length, i + B);
      $('#runTxt', this.el).textContent = `${U.int(done)} of ${U.int(send.length)}`;
      $('#runBar', this.el).style.width = (done / send.length * 100).toFixed(1) + '%';
    }
    // v111: each driving licence where the Caryaati data says (also for customers already in the base) + the unclear ones
    // asked in the Missing tab
    const lic = st.items.filter(it => it.lic && it.lic.no).map(it => { const r = st.results.get(it.ref); const id = r && r.id ? r.id : (it.match && it.match.id);
      return id ? { id, want: it.lic.want, check: it.lic.check, no: it.lic.no, country: it.lic.country, type: it.lic.type } : null; }).filter(Boolean);
    st.lic = { moved: 0, flagged: 0, cleared: 0 };
    if (lic.length) {
      $('#runTxt', this.el).textContent = 'Checking where the driving licences were issued…';
      for (let i = 0; i < lic.length; i += 1000) {
        try { const r = await API.call('cu_licence_set', { p_rows: lic.slice(i, i + 1000), p_file: st.file }); ['moved', 'flagged', 'cleared'].forEach(k => { st.lic[k] += r[k] || 0; }); }
        catch (e) { st.lic.error = errMsg(e); }
      }
    }
    st.step = 'done';
    if (st.shared) { let made = 0; st.results.forEach(r => { if (r.status === 'created') made++; }); st.shared.saved({ rows: st.rows.length, text: `${made} new customers` }).then(() => st.shared.go()); }
    await Data.load();
    if (S.view === 'import') this.step5();
  },
  outcome(it) {
    const r = S.imp.results && S.imp.results.get(it.ref);
    if (r) return { st: r.status, note: r.error || (r.status === 'updated' ? 'Filled in: ' + (r.fields || []).map(f => f.replace(/_/g, ' ')).join(', ') : r.status === 'created' && r.missing && r.missing.length ? 'Incomplete: ' + r.missing.map(k => (MISSING[k] || [k])[0]).join(', ') : ''), id: r.id };
    if (it.status === 'invalid') return { st: 'failed', note: it.reason };
    if (it.status === 'repeat') return { st: 'skipped', note: 'Repeated in the file — ' + it.why };
    if (it.status === 'dup' || it.status === 'maybe') return { st: 'skipped', note: `${IMP_ST[it.status][0]} of ${it.match.name} (${it.why}) — skipped` };
    return { st: 'skipped', note: '' };
  },
  step5() {
    const st = S.imp;
    const sum = { created: 0, updated: 0, unchanged: 0, skipped: 0, duplicate: 0, failed: 0 }; let inc = 0;
    st.items.forEach(it => { const o = this.outcome(it); sum[o.st] = (sum[o.st] || 0) + 1; const r = st.results.get(it.ref); if (r && r.status === 'created' && !r.complete) inc++; });
    this.el.innerHTML = PCRAed.mark(`${this.steps(5)}
      <div class="card cu-done"><div class="dz-ico ok">${icon('check')}</div><div class="grow"><h3>Import finished</h3><p class="muted">${esc(st.file)} · ${U.int(st.items.length)} rows checked</p></div>
        <div class="btn-group"><button class="btn" data-report>${icon('xls')}Download report</button><a class="btn" href="#/incomplete">${icon('alert')}Incomplete profiles</a><button class="btn btn-primary" data-again>${icon('upload')}Import another file</button></div></div>
      <div class="kpis cu-kpis mt">${Object.entries(RES_ST).map(([k, [l, t]]) => `<div class="card kpi t-${t}"><div class="kpi-top"><span class="kpi-label">${l}</span></div><div class="kpi-value">${U.int(sum[k] || 0)}</div><div class="kpi-sub">${k === 'created' ? `${U.int(inc)} of them incomplete` : k === 'updated' ? 'empty fields filled in' : k === 'unchanged' ? 'had nothing new' : k === 'skipped' ? 'duplicates / repeats you skipped' : k === 'duplicate' ? 'found on file while saving' : 'see the report'}</div></div>`).join('')}</div>
      ${st.lic && (st.lic.moved || st.lic.flagged || st.lic.error) ? `<div class="notice ${st.lic.error ? 'rose' : 'sky'} mt">${icon('steering')}<span>${st.lic.error ? `The driving licences could not be checked: ${esc(st.lic.error)}` : `Driving licences: <b>${U.int(st.lic.moved)}</b> moved to where the Caryaati data says (UAE / home country)${st.lic.flagged ? ` · <b>${U.int(st.lic.flagged)}</b> unclear — <a href="#/incomplete">confirm them in Incomplete profiles</a> (“issued in the UAE or another country?”)` : ''}.`}</span></div>` : ''}
      ${sum.failed || sum.duplicate ? `<div class="notice amber mt">${icon('alert')}<span>Download the report to see why ${U.int(sum.failed + sum.duplicate)} rows were not imported. Fix them in the file and import it again — rows already imported are recognised and skipped.</span></div>` : ''}`);
    $('[data-report]', this.el).addEventListener('click', () => this.report(true));
    $('[data-again]', this.el).addEventListener('click', () => { S.imp = null; this.step1(); });
  },
  /** Excel report: every row with its check result / outcome and the original columns */
  async report(after) {
    const st = S.imp;
    try { await Libs.load('xlsx'); } catch (e) { return Toast.err('Excel library could not load'); }
    const rows = st.items.map(it => {
      const o = after ? this.outcome(it) : null;
      const base = { 'Row': it.line, 'Name': it.d.name || '', 'Check': IMP_ST[it.status][0], 'Matches': it.match ? `${it.match.name} (#${it.match.id}) · ${it.why}` : it.why || '' };
      if (after) { base['Result'] = RES_ST[o.st] ? RES_ST[o.st][0] : o.st; base['Details'] = o.note || ''; }
      else base['Action'] = this.willSend(it) ? (it.status === 'new' || it.decision === 'create' ? 'Create' : 'Fill empty fields') : 'Skip';
      base['Category'] = it.cat ? CAT[it.cat].label : 'Needs classification';
      base['Missing (required)'] = it.miss.map(k => (MISSING[k] || [k])[0]).join(', ');
      base['Warnings'] = it.issues.join('; ');
      st.headers.forEach((h, i) => { base['File: ' + h] = it.src[i] == null ? '' : String(it.src[i]); });
      return base;
    });
    const order = after ? { failed: 0, duplicate: 1, skipped: 2, unchanged: 3, updated: 4, created: 5 } : null;
    if (after) rows.sort((a, b) => (order[Object.keys(RES_ST).find(k => RES_ST[k][0] === a.Result)] ?? 9) - (order[Object.keys(RES_ST).find(k => RES_ST[k][0] === b.Result)] ?? 9) || a.Row - b.Row);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = Object.keys(rows[0] || {}).map(k => ({ wch: Math.min(48, Math.max(8, k.length + 2)) }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    XLSX.utils.book_append_sheet(wb, ws, after ? 'Import result' : 'Import check');
    const probs = rows.filter(r => after ? ['Failed', 'Duplicate'].includes(r.Result) : r.Check === 'Cannot import');
    if (probs.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(probs), 'Errors');
    XLSX.writeFile(wb, `${after ? 'import_report' : 'import_check'}_${st.file.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_')}_${today()}.xlsx`, { compression: true });
  }
};
/** CSV / TSV text → rows (quotes supported) */
function parseDelimited(text, delim) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"' && cur === '') { q = true; continue; }
    if (ch === delim) { row.push(cur); cur = ''; continue; }
    if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; continue; }
    cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

/* ------------------------------ start ------------------------------ */
global.PCRCustomers = { S, Data, Views, VIEW_META, parseDelimited, Form, Import, Search, parsePhone, parseDate, missingOf, App, can, canC, docState, avatar, catChip, phoneText, DOCS, EXPIRY_SOON };
// Other sections (Reservations) open the SAME customer / company forms — one form, one set of rules,
// one database function (cu_save / cu_save_company). They set window.PCR_CUSTOMERS_EMBED before
// loading this file; the Customers Base page itself does not start then.
if (global.PCR_CUSTOMERS_EMBED) {
  const wait = (open, opts) => new Promise(resolve => {
    let done = false;
    open(Object.assign({}, opts, { onSaved: r => { done = true; resolve(r); }, onCancel: () => { if (!done) resolve(null); } }));
  });
  global.PCRCustomerForm = {
    init(me) { S.me = me; },
    can: action => canC(action),
    canCompany: action => canCo(action),
    /** new (id = null) or existing customer; resolves with the saved customer, or null when closed */
    customer: (id, opts = {}) => wait(o => Form.customer(id, o), opts),
    /** new additional driver of main {id, name} */
    driver: (main, opts = {}) => wait(o => Form.customer(null, o), Object.assign({}, opts, { main })),
    company: (id, opts = {}) => wait(o => Form.company(id, o), opts),
    isOpen: () => Side.isOpen('form')
  };
} else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.boot()); else App.boot();



})(window);
