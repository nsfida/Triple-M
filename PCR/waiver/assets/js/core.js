/* =====================================================================
   Premium Car Rentals workspace — shared runtime  (assets/js/core.js)
   ---------------------------------------------------------------------
   Loaded by every page: home, Deposit Waiver, Collection Center,
   Vehicles Center (and future modules). Provides:
     CONFIG · U (formatting/parsing) · API (sign-in session + RPC)
     UI kit: $, $$, icon, Toast, Modal, DataTable, Exporter
     App registry (home tiles + sidebar "Apps" links) · icons · theme
   Everything is exposed on window.PCR.
   ===================================================================== */
(function (global) {
'use strict';

// Site root (where index.html lives), worked out from this script's URL
const ROOT = (function () {
  const s = document.currentScript && document.currentScript.src;
  return s ? s.replace(/assets\/js\/core\.js(\?.*)?$/, '') : '/';
})();
const PCR_ROOT = () => ROOT;
const ASSET_V = '18';   // set by the build (cache-busting)

/* =====================================================================
   1. CONFIG & UTILITIES
   ===================================================================== */
const CONFIG = Object.assign({
  SUPABASE_URL: 'https://vvkyhhnoezbafqsjdejp.supabase.co',
  SUPABASE_KEY: 'sb_publishable_4RJUhEn8zbr9g82ZStqY-Q_7jKEO0sD',
  CHUNK_SIZE: 400,
  PDFJS: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  PDFJS_WORKER: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  APP_NAME: 'Deposit Waiver Control Center'
}, (global && global.DW_CONFIG) || {});

const MONTHS = { jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, sept:9, oct:10, nov:11, dec:12,
  january:1, february:2, march:3, april:4, june:6, july:7, august:8, september:9, october:10, november:11, december:12 };
const MON_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const U = {
  /** HTML-escape anything */
  esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  },
  /** Normalise a header: lower-case, alphanumerics only ("Contract no." → "contractno") */
  norm(h) { return String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9]/g, ''); },
  /** Collapse whitespace / non-breaking spaces */
  clean(s) { return s == null ? '' : String(s).replace(/[   \t\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim(); },
  isBlank(v) { return v == null || (typeof v === 'string' && v.trim() === ''); },

  /** Robust number parser: 1,234.50 | "AED 1,234" | (123.00) | "-" | "" */
  num(v) {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    let s = String(v).trim();
    if (!s || s === '-' || s === '--') return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
    s = s.replace(/[^0-9.\-]/g, '');
    if (!s || s === '.' || s === '-') return null;
    const n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -Math.abs(n) : n;
  },
  num0(v) { const n = U.num(v); return n == null ? 0 : n; },
  r2(n) { return n == null ? null : Math.round((+n + Number.EPSILON) * 100) / 100; },

  /* ---------- dates: every format → {y,m,d,H,M,S} ---------- */
  fromSerial(v) {
    const ms = Math.round(v * 86400) * 1000;
    const d = new Date(Date.UTC(1899, 11, 30) + ms);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), H: d.getUTCHours(), M: d.getUTCMinutes(), S: d.getUTCSeconds() };
  },
  _year(y) { y = +y; return y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y; },
  _hour(h, ap) { h = +h; if (!ap) return h; ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) return h + 12; if (ap === 'am' && h === 12) return 0; return h; },
  _valid(o) {
    if (!o || !o.y || o.m < 1 || o.m > 12 || o.d < 1 || o.d > 31 || o.y < 1950 || o.y > 2150) return null;
    const t = new Date(Date.UTC(o.y, o.m - 1, o.d));
    if (t.getUTCMonth() !== o.m - 1) return null;
    o.H = o.H || 0; o.M = o.M || 0; o.S = o.S || 0;
    if (o.H > 23 || o.M > 59 || o.S > 59) return null;
    return o;
  },
  /** Parse any date/time cell. Day-first for ambiguous numeric dates (UAE convention). */
  parseDT(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) {
      if (isNaN(v)) return null;
      return U._valid({ y: v.getFullYear(), m: v.getMonth() + 1, d: v.getDate(), H: v.getHours(), M: v.getMinutes(), S: v.getSeconds() });
    }
    if (typeof v === 'number') return (v > 18000 && v < 90000) ? U._valid(U.fromSerial(v)) : null;
    let s = U.clean(v);
    if (!s) return null;
    if (/^\d{5}(\.\d+)?$/.test(s)) return U.parseDT(parseFloat(s));
    const T = '(?:[ T,]+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?(?:\\.\\d+)?\\s*([AaPp]\\.?[Mm]\\.?)?)?';
    let m;
    // 25-Nov-2026 [6:37 PM] | 25 Nov 2026 | 25/Nov/26
    if ((m = s.match(new RegExp('^(\\d{1,2})[-\\s/.]+([A-Za-z]{3,9})[-\\s/.,]+(\\d{2,4})' + T + '$')))) {
      const mo = MONTHS[m[2].toLowerCase()]; if (!mo) return null;
      return U._valid({ y: U._year(m[3]), m: mo, d: +m[1], H: U._hour(m[4] || 0, m[7] && m[7].replace(/\./g, '')), M: +(m[5] || 0), S: +(m[6] || 0) });
    }
    // Nov 25, 2026 [time]
    if ((m = s.match(new RegExp('^([A-Za-z]{3,9})[-\\s/.]+(\\d{1,2})(?:st|nd|rd|th)?,?[-\\s/.]+(\\d{2,4})' + T + '$')))) {
      const mo = MONTHS[m[1].toLowerCase()]; if (!mo) return null;
      return U._valid({ y: U._year(m[3]), m: mo, d: +m[2], H: U._hour(m[4] || 0, m[7] && m[7].replace(/\./g, '')), M: +(m[5] || 0), S: +(m[6] || 0) });
    }
    // ISO 2026-11-25[T18:37[:00]][Z|+04:00]
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/))) {
      return U._valid({ y: +m[1], m: +m[2], d: +m[3], H: +(m[4] || 0), M: +(m[5] || 0), S: +(m[6] || 0) });
    }
    // Numeric d/m/y — day-first unless impossible
    if ((m = s.match(new RegExp('^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{2,4})' + T + '$')))) {
      let a = +m[1], b = +m[2], d, mo;
      if (a > 12) { d = a; mo = b; } else if (b > 12) { d = b; mo = a; } else { d = a; mo = b; }
      return U._valid({ y: U._year(m[3]), m: mo, d, H: U._hour(m[4] || 0, m[7] && m[7].replace(/\./g, '')), M: +(m[5] || 0), S: +(m[6] || 0) });
    }
    return null;
  },
  pad(n) { return String(n).padStart(2, '0'); },
  isoDate(v) { const o = U.parseDT(v); return o ? `${o.y}-${U.pad(o.m)}-${U.pad(o.d)}` : null; },
  isoDT(v) { const o = U.parseDT(v); return o ? `${o.y}-${U.pad(o.m)}-${U.pad(o.d)} ${U.pad(o.H)}:${U.pad(o.M)}:${U.pad(o.S)}` : null; },
  /** integer day number for date math (timezone-safe) */
  dayNum(v) { const o = U.parseDT(v); return o ? Math.floor(Date.UTC(o.y, o.m - 1, o.d) / 86400000) : null; },
  /** fractional days incl. time */
  dayFrac(v) { const o = U.parseDT(v); return o ? Date.UTC(o.y, o.m - 1, o.d, o.H, o.M, o.S) / 86400000 : null; },
  todayISO() { const d = new Date(); return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`; },
  todayNum() { return U.dayNum(U.todayISO()); },
  addDaysISO(iso, n) { const dn = U.dayNum(iso); if (dn == null) return null; const d = new Date((dn + n) * 86400000); return `${d.getUTCFullYear()}-${U.pad(d.getUTCMonth() + 1)}-${U.pad(d.getUTCDate())}`; },
  fmtDate(v) { const o = U.parseDT(v); return o ? `${U.pad(o.d)} ${MON_SHORT[o.m - 1]} ${o.y}` : ''; },
  fmtTime(o) { const h = o.H % 12 || 12; return `${h}:${U.pad(o.M)} ${o.H < 12 ? 'AM' : 'PM'}`; },
  fmtDT(v) { const o = U.parseDT(v); return o ? `${U.pad(o.d)} ${MON_SHORT[o.m - 1]} ${o.y}, ${U.fmtTime(o)}` : ''; },
  /** timestamptz from the DB → local display */
  fmtTS(v) { if (!v) return ''; const d = new Date(v); return isNaN(d) ? U.fmtDT(v) : U.fmtDT(d); },
  monthKey(v) { const o = U.parseDT(v); return o ? `${o.y}-${U.pad(o.m)}` : null; },
  monthLabel(k) { const [y, m] = k.split('-'); return `${MON_SHORT[+m - 1]} ${String(y).slice(2)}`; },
  toJSDate(v) { const o = U.parseDT(v); return o ? new Date(o.y, o.m - 1, o.d, o.H, o.M, o.S) : null; },

  money(v, cur) {
    if (v == null || v === '') return '';
    if (Math.abs(+v) < 0.005) v = 0;
    const s = Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return cur ? `${cur} ${s}` : s;
  },
  int(v) { return v == null ? '' : Number(v).toLocaleString('en-US'); },
  compact(v) {
    const n = Number(v) || 0, a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.0+$/, '') + 'M';
    if (a >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  },
  plural(n, w, p) { return `${U.int(n)} ${n === 1 ? w : (p || w + 's')}`; },
  initials(name) { return U.clean(name).split(' ').filter(Boolean).slice(0, 2).map(s => s[0]).join('').toUpperCase() || '?'; },
  titleCase(s) {
    return U.clean(s).toLowerCase().replace(/(^|[\s\-'(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  },
  escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); },
  sum(arr, f) { let t = 0; for (const x of arr) t += +(f ? f(x) : x) || 0; return U.r2(t); },
  groupBy(arr, f) { const m = new Map(); for (const x of arr) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; },
  debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; },
  sleep(ms) { return new Promise(r => setTimeout(r, ms)); },

  /* ---------- phones → WhatsApp-ready digits ---------- */
  phone(raw, cc) {
    cc = String(cc || '971');
    if (raw == null || raw === '') return { digits: '', valid: false, kind: 'missing', display: '' };
    let s = typeof raw === 'number' ? String(Math.round(raw)) : String(raw);
    let d = s.replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (!d) return { digits: '', valid: false, kind: 'missing', display: U.clean(s) };
    let out = d, kind = 'check';
    if (cc === '971') {
      if (/^9710\d{9}$/.test(d)) out = '971' + d.slice(4);
      else if (/^05\d{8}$/.test(d)) out = '971' + d.slice(1);
      else if (/^5\d{8}$/.test(d)) out = '971' + d;
      if (/^9715\d{8}$/.test(out)) kind = 'uae';
      else if (/^971[234679]\d{7}$/.test(out) || /^0?[234679]\d{7}$/.test(d)) kind = 'landline';
      else if (!out.startsWith('971') && /^[1-9]\d{10,14}$/.test(out)) kind = 'intl';
    } else {
      if (d.startsWith('0')) out = cc + d.slice(1);
      else if (!d.startsWith(cc)) out = cc + d;
      kind = /^\d{10,15}$/.test(out) ? 'local' : 'check';
    }
    const valid = kind === 'uae' || kind === 'intl' || kind === 'local';
    let display = '+' + out;
    if (kind === 'uae') display = `+971 ${out.slice(3, 5)} ${out.slice(5, 8)} ${out.slice(8)}`;
    return { digits: out, valid, kind, display };
  }
};

/* =====================================================================
   2. ENGINE
/* =====================================================================
   API — Supabase RPC wrapper (session-token based, shared sign-in)
   ===================================================================== */
const STORE_KEY = 'dw_session';
const API = {
  client: null,
  token: null,
  init() {
    if (this.client) return this.client;
    if (!global.supabase || !global.supabase.createClient) throw new Error('Supabase library failed to load. Check your internet connection.');
    this.client = global.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    return this.client;
  },
  async rpc(fn, params) {
    this.init();
    const { data, error } = await this.client.rpc(fn, params || {});
    if (error) {
      const msg = error.message || String(error);
      if (/SESSION_EXPIRED/.test(msg)) { API.onExpired(); throw new Error('Your session has expired. Please sign in again.'); }
      if (/Could not find the function|schema cache/i.test(msg)) throw new Error('Database is not set up yet — run the SQL files in the migrations folder in Supabase (in order).');
      if (/Failed to fetch|NetworkError/i.test(msg)) throw new Error('Cannot reach the database. Check your connection.');
      throw new Error(msg);
    }
    return data;
  },
  call(fn, params) { return this.rpc(fn, Object.assign({ p_token: this.token }, params || {})); },
  // Called when the server says the session has ended (each page may replace it)
  onExpired() { API.clearSession(); location.replace(PCR_ROOT() + '?expired=1'); },
  saveSession(s, remember) {
    try {
      const v = JSON.stringify(s);
      (remember ? localStorage : sessionStorage).setItem(STORE_KEY, v);
      (remember ? sessionStorage : localStorage).removeItem(STORE_KEY);
    } catch (e) { /* storage unavailable */ }
  },
  loadSession() {
    try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  },
  clearSession() { try { localStorage.removeItem(STORE_KEY); sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ } }
};

/* =====================================================================
   UI kit — helpers, toasts, modal, DataTable, exports
   ===================================================================== */
const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const icon = (name, cls) => `<svg viewBox="0 0 24 24"${cls ? ` class="${cls}"` : ''}><use href="#i-${name}"/></svg>`;

/* ---------- toasts ---------- */
const Toast = {
  show(msg, type = 'info', sub = '', ms = 4200) {
    const ic = { success: 'check', error: 'alert', warn: 'alert', info: 'info' }[type] || 'info';
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${icon(ic)}<div>${U.esc(msg)}${sub ? `<small>${U.esc(sub)}</small>` : ''}</div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms);
  },
  ok(m, s) { this.show(m, 'success', s); }, err(m, s) { this.show(m, 'error', s, 6500); }, warn(m, s) { this.show(m, 'warn', s, 5500); }
};

/* ---------- modal ---------- */
const Modal = {
  open({ title, sub = '', body = '', foot = '', size = '', onOpen }) {
    const m = $('#modal');
    m.className = 'modal ' + size;
    m.innerHTML = `<div class="m-head"><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div><button class="icon-btn ghost" data-close>${icon('x')}</button></div>
      <div class="m-body">${body}</div>${foot ? `<div class="m-foot">${foot}</div>` : ''}`;
    $('#modalWrap').hidden = false;
    m.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => Modal.close()));
    if (onOpen) onOpen(m);
    const f = m.querySelector('input:not([type=hidden]),textarea,select');
    if (f) setTimeout(() => f.focus(), 60);
    return m;
  },
  close() { $('#modalWrap').hidden = true; $('#modal').innerHTML = ''; if (Modal._onClose) { const f = Modal._onClose; Modal._onClose = null; f(); } },
  confirm(title, text, okLabel = 'Confirm', danger = false) {
    return new Promise(res => {
      Modal._onClose = () => res(false);
      Modal.open({ title, size: 'narrow', body: `<p class="muted">${text}</p>`,
        foot: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="mOk">${okLabel}</button>`,
        onOpen: m => m.querySelector('#mOk').addEventListener('click', () => { Modal._onClose = null; Modal.close(); res(true); }) });
    });
  }
};

/* =====================================================================
   Libs — load the heavy libraries only when a page needs them
   ===================================================================== */
const Libs = {
  src: {
    xlsx: ['https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'],
    pdf: ['https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js'],
    chart: ['https://cdn.jsdelivr.net/npm/chart.js@4.4.6/dist/chart.umd.min.js']
  },
  ready: { xlsx: () => !!global.XLSX, pdf: () => !!(global.jspdf && global.jspdf.jsPDF && global.jspdf.jsPDF.API.autoTable), chart: () => !!global.Chart },
  pending: {},
  script(url) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = url; s.async = false;
      s.onload = res; s.onerror = () => rej(new Error('Could not load ' + url)); document.head.appendChild(s);
    });
  },
  load(...names) {
    return Promise.all(names.map(n => {
      if (Libs.ready[n] && Libs.ready[n]()) return Promise.resolve();
      if (!Libs.pending[n]) Libs.pending[n] = Libs.src[n].reduce((p, u) => p.then(() => Libs.script(u)), Promise.resolve()).catch(e => { Libs.pending[n] = null; throw e; });
      return Libs.pending[n];
    }));
  }
};

/* =====================================================================
   DataTable — sortable, searchable, paginated, selectable, exportable
   ===================================================================== */
class DataTable {
  constructor(el, o) {
    this.el = typeof el === 'string' ? $(el) : el;
    this.o = Object.assign({ pageSize: 25, selectable: false, search: true, rowKey: r => r.contract_no, title: 'Export', exportName: 'export', toolbar: '', bulk: '', emptyText: 'No records match the current filters.', totals: true }, o);
    this.allCols = this.o.columns;
    this.cols = this.allCols.filter(c => !c.hidden);
    this.rows = [];
    this.view = [];
    this.q = '';
    this.page = 1;
    this.pageSize = +(localStorage.getItem('dw_ps') || this.o.pageSize);
    this.sort = this.o.sort || null;
    this.sel = new Set();
    this.build();
  }
  build() {
    const exp = `<div class="dd" data-dd><button class="btn btn-sm">${icon('download')}Export<svg viewBox="0 0 24 24" style="transform:rotate(90deg);font-size:12px"><use href="#i-chevron"/></svg></button>
      <div class="dd-menu"><button data-exp="xlsx">${icon('xls')}Excel (.xlsx)</button><button data-exp="csv">${icon('doc')}CSV</button><button data-exp="pdf">${icon('pdf')}PDF report</button>
      ${this.o.selectable ? '<hr><button data-exp="xlsx-sel">' + icon('xls') + 'Selected rows → Excel</button>' : ''}</div></div>`;
    this.el.classList.add('card', 'dt');
    this.el.innerHTML = `<div class="dt-bar">
        ${this.o.search ? `<div class="dt-search">${icon('search')}<input type="search" placeholder="Search in table…"></div>` : ''}
        <div class="dt-sel"><span class="dt-sel-n"></span>${this.o.bulk}<button class="icon-btn sm ghost" data-clear title="Clear selection">${icon('x')}</button></div>
        <span class="spacer"></span>${this.o.toolbar}${exp}</div>
      <div class="dt-scroll"><table class="tbl"><thead></thead><tbody></tbody><tfoot></tfoot></table></div>
      <div class="dt-foot"><span class="dt-count"></span><span class="spacer"></span>
        <label class="nowrap">Rows <select class="select input-sm dt-ps" style="width:76px;display:inline-block;margin-left:6px">${[10, 25, 50, 100, 250].map(n => `<option ${n === this.pageSize ? 'selected' : ''}>${n}</option>`).join('')}<option value="100000" ${this.pageSize > 1000 ? 'selected' : ''}>All</option></select></label>
        <div class="pager"></div></div>`;
    const s = this.el.querySelector('.dt-search input');
    if (s) s.addEventListener('input', U.debounce(() => { this.q = s.value.trim().toLowerCase(); this.page = 1; this.apply(); }, 160));
    this.el.querySelector('.dt-ps').addEventListener('change', e => { this.pageSize = +e.target.value; try { localStorage.setItem('dw_ps', this.pageSize); } catch (x) { /* */ } this.page = 1; this.render(); });
    this.el.addEventListener('click', e => this.onClick(e));
    this.el.addEventListener('change', e => {
      if (e.target.matches('.row-cb')) { const k = e.target.dataset.k; e.target.checked ? this.sel.add(k) : this.sel.delete(k); e.target.closest('tr').classList.toggle('selected', e.target.checked); this.updSel(); }
      if (e.target.matches('.all-cb')) { const pageRows = this.pageRows(); pageRows.forEach(r => { const k = String(this.o.rowKey(r)); e.target.checked ? this.sel.add(k) : this.sel.delete(k); }); this.render(); }
    });
  }
  setRows(rows) { this.rows = rows || []; const keys = new Set(this.rows.map(r => String(this.o.rowKey(r)))); for (const k of [...this.sel]) if (!keys.has(k)) this.sel.delete(k); this.apply(); }
  apply() {
    let v = this.rows;
    if (this.q) {
      const terms = this.q.split(/\s+/).filter(Boolean);
      v = v.filter(r => {
        const hay = (r.search || '') + ' ' + this.cols.map(c => { try { return c.get ? c.get(r) : r[c.key]; } catch (e) { return ''; } }).join(' ').toLowerCase();
        return terms.every(t => hay.includes(t));
      });
    }
    if (this.sort) {
      const c = this.cols.find(x => x.key === this.sort.key);
      if (c) {
        const get = c.sortGet || c.get || (r => r[c.key]);
        const dir = this.sort.dir === 'desc' ? -1 : 1;
        v = v.slice().sort((a, b) => {
          let x = get(a), y = get(b);
          if (x == null || x === '') return 1; if (y == null || y === '') return -1;
          if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
          return String(x).localeCompare(String(y), undefined, { numeric: true }) * dir;
        });
      }
    }
    this.view = v;
    const maxPage = Math.max(1, Math.ceil(v.length / this.pageSize));
    if (this.page > maxPage) this.page = maxPage;
    this.render();
  }
  pageRows() { const s = (this.page - 1) * this.pageSize; return this.view.slice(s, s + this.pageSize); }
  render() {
    const thead = this.el.querySelector('thead'), tbody = this.el.querySelector('tbody'), tfoot = this.el.querySelector('tfoot');
    const pr = this.pageRows();
    const allSel = pr.length && pr.every(r => this.sel.has(String(this.o.rowKey(r))));
    thead.innerHTML = `<tr>${this.o.selectable ? `<th class="cb"><label class="check"><input type="checkbox" class="all-cb" ${allSel ? 'checked' : ''}><span></span></label></th>` : ''}${this.cols.map(c => {
      const sorted = this.sort && this.sort.key === c.key;
      const sortable = c.sortable !== false;
      return `<th class="${c.align || ''} ${sortable ? 'sortable' : ''} ${sorted ? 'sorted' : ''}" ${sortable ? `data-sort="${c.key}"` : ''} style="${c.width ? `width:${c.width}` : ''}">${c.label}${sortable ? `<span class="sort">${sorted ? (this.sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>` : ''}</th>`;
    }).join('')}</tr>`;
    if (!this.view.length) {
      tbody.innerHTML = `<tr><td colspan="${this.cols.length + (this.o.selectable ? 1 : 0)}"><div class="dt-empty">${icon('search')}<b>Nothing here</b>${U.esc(this.o.emptyText)}</div></td></tr>`;
    } else {
      tbody.innerHTML = pr.map(r => {
        const k = String(this.o.rowKey(r));
        const sel = this.sel.has(k);
        return `<tr class="${this.o.onRowClick ? 'click' : ''} ${sel ? 'selected' : ''}" data-k="${U.esc(k)}">${this.o.selectable ? `<td class="cb"><label class="check" onclick="event.stopPropagation()"><input type="checkbox" class="row-cb" data-k="${U.esc(k)}" ${sel ? 'checked' : ''}><span></span></label></td>` : ''}${this.cols.map(c => `<td class="${c.align || ''} ${c.cls || ''}">${c.html ? c.html(r) : U.esc(c.get ? c.get(r) : r[c.key])}</td>`).join('')}</tr>`;
      }).join('');
    }
    const sums = this.cols.filter(c => c.sum);
    if (this.o.totals && sums.length && this.view.length) {
      tfoot.innerHTML = `<tr>${this.o.selectable ? '<td></td>' : ''}${this.cols.map((c, i) => {
        if (c.sum) { const t = U.sum(this.view, c.get || (r => r[c.key])); return `<td class="right"><span class="amt">${U.money(t)}</span></td>`; }
        return i === 0 ? `<td>Total · ${U.int(this.view.length)}</td>` : '<td></td>';
      }).join('')}</tr>`;
    } else tfoot.innerHTML = '';
    // footer
    const from = this.view.length ? (this.page - 1) * this.pageSize + 1 : 0, to = Math.min(this.view.length, this.page * this.pageSize);
    this.el.querySelector('.dt-count').textContent = `Showing ${U.int(from)}–${U.int(to)} of ${U.int(this.view.length)}${this.view.length !== this.rows.length ? ` (filtered from ${U.int(this.rows.length)})` : ''}`;
    const pages = Math.max(1, Math.ceil(this.view.length / this.pageSize));
    const p = this.page, btns = [];
    const push = (n, l) => btns.push(`<button data-page="${n}" class="${n === p ? 'on' : ''}" ${n < 1 || n > pages ? 'disabled' : ''}>${l || n}</button>`);
    push(p - 1, '‹');
    const set = new Set([1, pages, p - 1, p, p + 1].filter(n => n >= 1 && n <= pages));
    let last = 0; [...set].sort((a, b) => a - b).forEach(n => { if (n - last > 1) btns.push('<button disabled>…</button>'); push(n); last = n; });
    push(p + 1, '›');
    this.el.querySelector('.pager').innerHTML = pages > 1 ? btns.join('') : '';
    this.updSel();
    if (this.o.afterRender) this.o.afterRender(this);
  }
  updSel() {
    const box = this.el.querySelector('.dt-sel');
    box.classList.toggle('on', this.sel.size > 0);
    this.el.querySelector('.dt-sel-n').textContent = `${this.sel.size} selected`;
    if (this.o.onSel) this.o.onSel(this.sel.size);
  }
  selectedRows() { return this.rows.filter(r => this.sel.has(String(this.o.rowKey(r)))); }
  clearSel() { this.sel.clear(); this.render(); }
  onClick(e) {
    const dd = e.target.closest('[data-dd]');
    $$('.dd.open').forEach(d => { if (d !== dd) d.classList.remove('open'); });
    if (dd && e.target.closest('[data-dd] > .btn')) { dd.classList.toggle('open'); e.stopPropagation(); return; }
    const exp = e.target.closest('[data-exp]');
    if (exp) { dd && dd.classList.remove('open'); this.export(exp.dataset.exp); return; }
    const th = e.target.closest('th[data-sort]');
    if (th) { const k = th.dataset.sort; this.sort = this.sort && this.sort.key === k ? { key: k, dir: this.sort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: (this.cols.find(c => c.key === k) || {}).numeric ? 'desc' : 'asc' }; this.apply(); return; }
    const pg = e.target.closest('[data-page]');
    if (pg && !pg.disabled) { this.page = +pg.dataset.page; this.render(); this.el.querySelector('.dt-scroll').scrollTop = 0; return; }
    if (e.target.closest('[data-clear]')) { this.clearSel(); return; }
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    const tr = e.target.closest('tbody tr[data-k]');
    if (tr && this.o.onRowClick) { const r = this.view.find(x => String(this.o.rowKey(x)) === tr.dataset.k); if (r) this.o.onRowClick(r); }
  }
  exportCols() { return this.allCols.filter(c => c.export !== false && (c.exp || c.get || c.key)); }
  async export(kind) {
    const rows = kind === 'xlsx-sel' ? this.selectedRows() : this.view;
    if (!rows.length) { Toast.warn('Nothing to export'); return; }
    try { await Libs.load(kind === 'pdf' ? 'pdf' : 'xlsx'); } catch (e) { return Toast.err('Could not load the export library', 'Check your internet connection.'); }
    const cols = this.exportCols();
    const name = `${this.o.exportName}_${U.todayISO()}`;
    if (kind === 'pdf') return Exporter.pdfTable(this.o.title, cols, rows, name, this.o.pdfSub);
    return Exporter.sheet(cols, rows, name, kind === 'csv' ? 'csv' : 'xlsx', this.o.title);
  }
}

/* =====================================================================
   Exporter — Excel / CSV / PDF
   ===================================================================== */
const Exporter = {
  // Each module sets this: { company, user, brand } for PDF headers/footers
  meta() { return { company: 'Premium Car Rentals', user: '', brand: 'Premium Car Rentals' }; },
  value(c, r) {
    const v = c.exp ? c.exp(r) : c.get ? c.get(r) : r[c.key];
    if (c.type === 'date') return v ? U.toJSDate(v) : null;
    if (c.type === 'num') return v == null || v === '' ? null : +v;
    return v == null ? '' : v;
  },
  text(c, r) {
    const v = c.exp ? c.exp(r) : c.get ? c.get(r) : r[c.key];
    if (c.type === 'date') return v ? (c.dt ? U.fmtDT(v) : U.fmtDate(v)) : '';
    if (c.type === 'num') return v == null || v === '' ? '' : U.money(v);
    return v == null ? '' : String(v);
  },
  sheet(cols, rows, name, fmt = 'xlsx', title = 'Data') {
    if (!global.XLSX) return Toast.err('Excel library not loaded');
    const data = rows.map(r => { const o = {}; cols.forEach(c => { o[c.xlabel || c.plain || U.clean(c.label.replace(/<[^>]+>/g, ''))] = Exporter.value(c, r); }); return o; });
    const ws = XLSX.utils.json_to_sheet(data, { cellDates: true, dateNF: 'dd-mmm-yyyy' });
    const hdr = Object.keys(data[0] || {});
    ws['!cols'] = hdr.map(h => ({ wch: Math.min(48, Math.max(10, h.length + 2, ...data.slice(0, 200).map(d => String(d[h] == null ? '' : (d[h] instanceof Date ? '00-Mmm-0000' : d[h])).length + 1))) }));
    // number format for money columns
    cols.forEach((c, i) => { if (c.type === 'num') { for (let r = 1; r <= data.length; r++) { const ref = XLSX.utils.encode_cell({ r, c: i }); if (ws[ref] && ws[ref].t === 'n') ws[ref].z = '#,##0.00'; } } });
    if (fmt === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      Exporter.download(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), name + '.csv');
    } else {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, String(title).replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Data');
      XLSX.writeFile(wb, name + '.xlsx', { compression: true });
    }
    Toast.ok(`Exported ${U.int(rows.length)} rows`, name + (fmt === 'csv' ? '.csv' : '.xlsx'));
  },
  download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  },
  pdfDoc(orientation = 'landscape') {
    if (!global.jspdf || !global.jspdf.jsPDF) { Toast.err('PDF library not loaded'); return null; }
    const doc = new global.jspdf.jsPDF({ orientation, unit: 'pt', format: 'a4' });
    if (typeof doc.autoTable !== 'function') { Toast.err('PDF table plugin not loaded'); return null; }
    return doc;
  },
  pdfHeader(doc, title, sub) {
    const W = doc.internal.pageSize.getWidth();
    doc.setFillColor(15, 21, 48); doc.rect(0, 0, W, 64, 'F');
    doc.setFillColor(79, 70, 229); doc.rect(0, 64, W, 3, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
    doc.text(Exporter.ascii(title), 32, 30);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(199, 208, 234);
    const m = Exporter.meta();
    doc.text(Exporter.ascii(`${m.company || ''}  |  Generated ${U.fmtDT(new Date())} by ${m.user || ''}${sub ? '  |  ' + sub : ''}`), 32, 48);
    doc.setTextColor(15, 23, 42);
    return 86;
  },
  pdfFooter(doc) {
    const n = doc.internal.getNumberOfPages(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120, 130, 150);
      doc.text(Exporter.ascii(Exporter.meta().brand || 'Premium Car Rentals'), 32, H - 18);
      doc.text(`Page ${i} of ${n}`, W - 32, H - 18, { align: 'right' });
    }
  },
  /** jsPDF core fonts are WinAnsi only — map common unicode to safe characters */
  ascii(s) { return String(s == null ? '' : s).replace(/[–—]/g, '-').replace(/[·•]/g, '|').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/→/g, '->').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ''); },
  pdfTable(title, cols, rows, name, sub) {
    const doc = Exporter.pdfDoc('landscape'); if (!doc) return;
    const y = Exporter.pdfHeader(doc, title, sub || `${U.int(rows.length)} rows`);
    const head = [cols.map(c => Exporter.ascii(c.plain || U.clean(c.label.replace(/<[^>]+>/g, ''))))];
    const body = rows.map(r => cols.map(c => Exporter.ascii(Exporter.text(c, r))));
    const sums = cols.map(c => c.sum ? U.money(U.sum(rows, c.get || (r => r[c.key]))) : '');
    const foot = cols.some(c => c.sum) ? [sums.map((s, i) => i === 0 && !s ? `Total (${rows.length})` : s)] : undefined;
    doc.autoTable({
      startY: y, head, body, foot, theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 4, lineColor: [228, 232, 240], lineWidth: .5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [241, 244, 249], textColor: [71, 85, 105], fontStyle: 'bold', fontSize: 7.5 },
      footStyles: { fillColor: [238, 240, 255], textColor: [55, 48, 163], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 251, 253] },
      columnStyles: Object.fromEntries(cols.map((c, i) => [i, c.type === 'num' ? { halign: 'right' } : {}])),
      margin: { left: 28, right: 28, bottom: 34 }
    });
    Exporter.pdfFooter(doc);
    doc.save(name + '.pdf');
    Toast.ok('PDF downloaded', name + '.pdf');
  }
};

/* =====================================================================
   App registry — home tiles and sidebar "Apps" links come from here.
   Add a module: one entry here + its folder (e.g. fleet/index.html).
   ===================================================================== */
function norm(u) {
  u = u || {};
  const admin = u.role === 'admin' || u.role === 'owner';
  const cc = u.cc || u.permissions || null;
  const lvl = v => (v === 'view' || v === 'edit') ? v : 'none';
  return {
    admin,
    dw: admin || (u.dw_role ? u.dw_role !== 'none' : u.dw_access !== false),
    cc,
    ccAny: admin || !cc || ['cash_vault', 'expenses', 'received'].some(k => cc[k] === 'view' || cc[k] === 'edit'),
    vc: admin ? 'edit' : lvl(u.vc || u.vc_access)
  };
}
const APPS = [
  { id: 'dw', path: 'deposit-waiver/', name: 'Deposit Waiver', full: 'Deposit Waiver Control Center',
    desc: 'Waivers, collections, Cardoo claims, matching & account', icon: 'shield', art: 'dw', assets: ['app.js?v=' + ASSET_V],
    keys: 'deposit waiver cardoo claims collections contracts bookings matching dashboard reconciliation profitability',
    access: n => n.dw },
  { id: 'cc', path: 'collection-center/', name: 'Collection Center', full: 'Collection Center',
    desc: 'Cash Vault, Expenses, Received, daily reconciliation & reports', icon: 'cash', art: 'cc', assets: ['js/app.js?v=' + ASSET_V, 'css/cc.css?v=' + ASSET_V],
    keys: 'collection center cash vault expenses received reports refunds reconciliation staff balance rta',
    access: n => n.ccAny },
  { id: 'vc', path: 'vehicles/', name: 'Vehicles Center', full: 'Vehicles Center',
    desc: 'Fleet, registrations, Salik tags, rates, status & work orders', icon: 'car', art: 'vc', assets: ['app.js?v=' + ASSET_V, 'vehicles.css?v=' + ASSET_V],
    keys: 'vehicles fleet cars registration mulkiya expiry salik tag rates work orders maintenance plate chassis',
    access: n => n.vc !== 'none' }
];
const Apps = {
  list: APPS,
  norm,
  href: (app) => ROOT + app.path,
  home: () => ROOT,
  forUser: (user) => { const n = norm(user); return APPS.filter(a => a.access(n)); },
  canOpen: (id, user) => { const a = APPS.find(x => x.id === id); return !!a && a.access(norm(user)); },
  navHtml(currentId, user) {
    const link = (href, ic, label, attrs) => `<a href="${href}" class="nav-app" ${attrs || ''}><svg viewBox="0 0 24 24"><use href="#i-${ic}"/></svg><span>${label}</span></a>`;
    return '<div class="nav-group">Apps</div>' + link(ROOT, 'home', 'Home', 'data-view="home"') +
      Apps.forUser(user).filter(a => a.id !== currentId).map(a => link(ROOT + a.path, a.icon, a.name, `data-app="${a.id}"`)).join('');
  }
};

/* ---------- icons, toasts & modal containers, theme ---------- */
const SPRITE = `<svg width="0" height="0" style="position:absolute;top:0;left:0;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"> <defs> <symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-eye-off" viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6M9.9 9.9a3 3 0 004.2 4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-arrow-right" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-grid" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="3" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="14" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="14" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-wallet" viewBox="0 0 24 24"><path d="M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="14.5" r="1.4" fill="currentColor"/></symbol> <symbol id="i-file-check" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 14l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-radar" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12l6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-doc" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 13h6M9 17h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-receipt" viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8h6M9 12h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" fill="none" stroke="currentColor" stroke-width="1.8"/></symbol> <symbol id="i-logout" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-sidebar" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 4v16" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M21 12a9 9 0 01-15.5 6.3M3 12a9 9 0 0115.5-6.3M21 4v5h-5M3 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-pdf" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5" fill="none" stroke="currentColor" stroke-width="2"/><text x="12" y="17.5" font-size="6.2" font-family="Arial" font-weight="700" text-anchor="middle" fill="currentColor">PDF</text></symbol> <symbol id="i-xls" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 12l6 6M15 12l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-phone" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-mail" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 7l8.5 6 8.5-6" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-whatsapp" viewBox="0 0 24 24"><path d="M12 3a9 9 0 00-7.8 13.5L3 21l4.6-1.2A9 9 0 1012 3z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8.6 8.4c.2-.5.5-.5.8-.5h.5c.2 0 .4 0 .6.5l.7 1.7c.1.2.1.4 0 .6l-.4.6c-.1.2-.1.4 0 .6.6 1 1.4 1.8 2.4 2.4.2.1.4.1.6 0l.6-.5c.2-.2.4-.2.6-.1l1.7.8c.3.1.4.3.4.5 0 .5-.2 1.4-1.2 1.8-.9.4-2.2.2-3.9-.8a10 10 0 01-3.3-3.4c-.9-1.5-.8-2.8-.1-3.6" fill="currentColor"/></symbol> <symbol id="i-layers" viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 13l9 5 9-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-wand" viewBox="0 0 24 24"><path d="M4 20L15 9M14 4v3M18 6l-2 2M20 10h-3M12 6l2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></symbol> <symbol id="i-chevron" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-filter" viewBox="0 0 24 24"><path d="M4 5h16l-6 8v5l-4 2v-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 3l10 18H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4M12 17.5v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-send" viewBox="0 0 24 24"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-calendar" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></symbol> <symbol id="i-car" viewBox="0 0 24 24"><path d="M5 16V11l2-5h10l2 5v5M3 16h18v3H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="7.5" cy="13.5" r="1" fill="currentColor"/><circle cx="16.5" cy="13.5" r="1" fill="currentColor"/></symbol> <symbol id="i-sparkle" viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-external" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-database" viewBox="0 0 24 24"><ellipse cx="12" cy="5.5" rx="8" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-chart" viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-swap" viewBox="0 0 24 24"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-note" viewBox="0 0 24 24"><path d="M5 4h14v11l-5 5H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 20v-5h5M8 9h8M8 13h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-home" viewBox="0 0 24 24"><path d="M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-cash" viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 9.5v5M18 9.5v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-more" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></symbol> <symbol id="i-out" viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-in" viewBox="0 0 24 24"><path d="M17 7L7 17M15 17H7V9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-pie" viewBox="0 0 24 24"><path d="M12 3a9 9 0 109 9h-9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M15 3.5A9 9 0 0120.5 9H15z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-coins" viewBox="0 0 24 24"><ellipse cx="9" cy="7" rx="6" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7M9 14v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.6-2.4-2.9-5.5-3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-wrench" viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 00-5.4 5.4L3.5 17.5a2.1 2.1 0 003 3l5.8-5.8a4 4 0 005.4-5.4l-2.6 2.6-2.8-.4-.4-2.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-tag" viewBox="0 0 24 24"><path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="7.5" cy="7.5" r="1.5" fill="currentColor"/></symbol> <symbol id="i-gauge" viewBox="0 0 24 24"><path d="M4.9 19A9 9 0 1119.1 19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 13l4-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="13" r="1.6" fill="currentColor"/></symbol> <symbol id="i-print" viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="6" y="14" width="12" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-key" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.7 12.3L20 3m-3 3l2.5 2.5M14 9l2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-flag" viewBox="0 0 24 24"><path d="M5 21V4m0 0h11l-2 4 2 4H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-list" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.3" fill="currentColor"/><circle cx="4.5" cy="12" r="1.3" fill="currentColor"/><circle cx="4.5" cy="18" r="1.3" fill="currentColor"/></symbol> <symbol id="i-edit" viewBox="0 0 24 24"><path d="M4 20h4l10.5-10.5a2.8 2.8 0 00-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M13.5 6.5l4 4" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-history" viewBox="0 0 24 24"><path d="M3 12a9 9 0 103-6.7L3 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3v5h5M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-csv" viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v6h6M8 13h8M8 17h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> </defs> </svg>`;
function mountShell() {
  if (!document.getElementById('pcrSprite')) document.body.insertAdjacentHTML('afterbegin', SPRITE.replace('<svg ', '<svg id="pcrSprite" '));
  if (!document.getElementById('toasts')) document.body.insertAdjacentHTML('beforeend', '<div class="toasts" id="toasts"></div>');
  if (!document.getElementById('modalWrap')) document.body.insertAdjacentHTML('beforeend', '<div class="modal-wrap" id="modalWrap" hidden><div class="modal" id="modal" role="dialog" aria-modal="true"></div></div>');
  const mw = document.getElementById('modalWrap');
  if (!mw.dataset.bound) { mw.dataset.bound = '1'; mw.addEventListener('mousedown', e => { if (e.target === mw) Modal.close(); }); document.addEventListener('keydown', e => { if (e.key === 'Escape' && !mw.hidden) Modal.close(); }); }
}
const Theme = {
  get: () => document.documentElement.getAttribute('data-theme') || 'light',
  set(t) { document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('dw_theme', t); } catch (e) { /* */ } document.dispatchEvent(new CustomEvent('pcr:theme', { detail: t })); },
  toggle() { Theme.set(Theme.get() === 'dark' ? 'light' : 'dark'); },
  bindButton(btn) {
    if (!btn) return;
    const paint = () => { const u = btn.querySelector('use'); if (u) u.setAttribute('href', Theme.get() === 'dark' ? '#i-sun' : '#i-moon'); };
    btn.addEventListener('click', () => { Theme.toggle(); paint(); }); paint();
  }
};
if (document.body) mountShell(); else document.addEventListener('DOMContentLoaded', mountShell);

// Older module code calls these names (shared/apps.js); keep them working
const compat = { HOME: ROOT, navHtml: (id, u) => Apps.navHtml(id, u), canOpen: (id, u) => Apps.canOpen(id, u), appsFor: u => Apps.forUser(u), norm: u => Apps.norm(u) };

global.PCR = Object.assign({ ROOT, VERSION: 'v' + ASSET_V, CONFIG, MONTHS, MON_SHORT, U, API, STORE_KEY, $, $$, icon, Toast, Modal, DataTable, Exporter, Libs, Apps, Theme, mountShell }, compat);
})(window);
