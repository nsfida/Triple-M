/* =====================================================================
   PRS · Premium Rental Solution — shared runtime  (assets/js/core.js)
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
// v146: the Dirham symbol (website/site/aed.js). If that file is missing, every amount is shown with the letters AED, as before
if (!global.PCRAed) global.PCRAed = { SYM: 'AED', CSS: '', amt: x => `AED ${x}`, mark: h => (h == null ? '' : h), put: (el, t) => { el.textContent = t; return el; }, pdf: l => (l && l.jsPDF) || l, family: f => f, canvas: t => `AED ${t}`, text: n => `AED ${n}`, html: n => `AED ${n}` };

// Site root (where index.html lives), worked out from this script's URL
const ROOT = (function () {
  const s = document.currentScript && document.currentScript.src;
  return s ? s.replace(/assets\/js\/core\.js(\?.*)?$/, '') : '/';
})();
const PCR_ROOT = () => ROOT;
/** the page was opened inside another page of PRS to import a shared file (assets/js/shared-import.js) */
const EMBED = (() => { try { return /[?&]import=1(&|$)/.test(location.search) && window.parent !== window && window.parent.location.origin === location.origin; } catch (e) { return false; } })();

// v123: turning the mouse wheel scrolls the page, never the figure: browsers step the number box that has the focus
// (140 → 139.99). The box is left before that happens; what was typed stays.
window.addEventListener('wheel', e => {
  const t = document.activeElement;
  if (t && t.tagName === 'INPUT' && t.type === 'number' && (t === e.target || t.contains(e.target))) t.blur();
}, { capture: true, passive: true });

// v121: date boxes tell the page about a date only when it is complete. While someone types, the browser reports every
// key (year 0002, 0020 …); lists were filtered, and rows saved, with a half typed date. Typed dates are now passed on when
// the box is left, on Enter, or after a pause; dates picked in the calendar at once. A two-digit year (26) becomes 2026.
(function dateGuard() {
  const isDate = t => t && t.tagName === 'INPUT' && (t.type === 'date' || t.type === 'datetime-local' || t.type === 'month');
  const st = new WeakMap(), get = t => { let x = st.get(t); if (!x) { x = { last: t.value, typing: false, held: false, tm: 0 }; st.set(t, x); } return x; };
  const year = v => Number(v.slice(0, v.indexOf('-'))), whole = v => { const y = year(v); return y >= 1900 && y <= 2200; };
  const commit = (t, leaving) => {
    const x = get(t); clearTimeout(x.tm);
    if (!x.held) { x.typing = x.typing && !leaving; return; }
    let v = t.value;
    if (v ? !whole(v) : t.validity.badInput) {
      if (!leaving) return;                       // still typing
      const y = v ? year(v) : 0, now = new Date().getFullYear();
      if (v && y > 0 && y < 100) { t.value = String(2000 + y > now + 20 ? 1900 + y : 2000 + y) + v.slice(v.indexOf('-')); }
      else t.value = x.last;                      // not a date: back to what it was
      v = t.value;
    }
    x.held = false; if (leaving) x.typing = false;
    if (v === x.last) return;
    x.last = v;
    t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const on = (type, fn) => window.addEventListener(type, fn, true);
  on('focusin', e => { if (isDate(e.target)) { const x = get(e.target); x.last = e.target.value; x.typing = x.held = false; } });
  on('keydown', e => {
    const t = e.target; if (!isDate(t)) return;
    if (e.key === 'Enter') { commit(t, true); return; }
    if (/^\d$|^(Backspace|Delete|ArrowUp|ArrowDown)$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) get(t).typing = true;
  });
  on('pointerdown', e => { if (isDate(e.target)) get(e.target).typing = false; });
  ['input', 'change'].forEach(type => on(type, e => {
    const t = e.target; if (!isDate(t)) return; const x = get(t);
    if (!e.isTrusted) { x.last = t.value; return; }
    if (!x.typing && (t.value ? whole(t.value) : !t.validity.badInput)) { x.last = t.value; x.held = false; return; }
    e.stopImmediatePropagation(); x.held = true; clearTimeout(x.tm); x.tm = setTimeout(() => commit(t, false), 1500);
  }));
  on('focusout', e => { if (isDate(e.target)) commit(e.target, true); });
})();
/* =====================================================================
   Time with AM / PM (v131)
   The time box of the browser follows the language of the computer (often 24 h) and cannot be told otherwise. On the pages that call
   PCR.Time12.start(), every date-and-time or time box gets a date, a time and an AM | PM switch in its place. The original box stays in
   the page (unseen, right behind it) and keeps the value in the same form as always (2026-12-30T14:00), with its name and its events, so
   nothing that reads, sets or saves it has to know. Typing works in two parts like the browser's own box (v132): 0520 → 05:20, the hour is
   complete after 05 and the next digits are the minutes; a click chooses the hour or the minutes; 2:30, 2 pm, 14:30 … also work.
   ↑ ↓ change it by 15 minutes (hour part chosen: by an hour); A / P for AM / PM.
   ===================================================================== */
const Time12 = {
  /** "14:05" → "2:05 PM" (also with a date in front of it) */
  fmt(s) { const m = /(\d{2}):(\d{2})(?::\d{2})?$/.exec(String(s || '').slice(0, 19).replace(/^\d{4}-\d{2}-\d{2}[T ]/, '')); return m ? `${+m[1] % 12 || 12}:${m[2]} ${+m[1] >= 12 ? 'PM' : 'AM'}` : ''; },
  /** what was typed → "HH:MM"; pm = the switch when the text does not say it */
  parse(t, pm) {
    const m = /^\s*(\d{1,2})(?:\s*[:.\s]\s*(\d{1,2})|(\d{2}))?\s*(a|p|am|pm|a\.m\.|p\.m\.)?\s*$/i.exec(String(t || '')); if (!m) return null;
    let h = +m[1]; const n = +(m[2] || m[3] || 0); if (h > 23 || n > 59) return null;
    if (m[4]) { if (h > 12 || !h) return null; h = h % 12 + (/^p/i.test(m[4]) ? 12 : 0); } else if (h >= 1 && h <= 12) h = h % 12 + (pm ? 12 : 0);
    return `${String(h).padStart(2, '0')}:${String(n).padStart(2, '0')}`;
  },
  /** the time in the box: always two digits for the hour */
  box(hm) { return Time12.fmt(hm).slice(0, -3).padStart(5, '0'); },
  /** digits typed so far → hour and minutes apart: "05" → "05:", "0520" → "05:20", "230" → "2:30", "1730" → "17:30" */
  split(t) {
    if (/[^\d:]/.test(t)) return t;                                     // "2 pm", "2.30": read when it is finished
    let [h, m] = t.includes(':') ? [t.slice(0, t.indexOf(':')), t.slice(t.indexOf(':') + 1).replace(/:/g, '')] : [t, null];
    if (m == null) { if (!h) return ''; const two = /^(0\d|1[0-2])/.test(h) ? 2 : h.length > 3 ? 2 : 1; if (h.length === 1) return /[3-9]/.test(h) ? h + ':' : h; m = h.slice(two); h = h.slice(0, two); }
    if (m.length > 2 && h.length === 1) { h += m[0]; m = m.slice(1); }
    return `${h.slice(0, 2)}:${m.slice(0, 2)}`;
  },
  dress(src) {
    if (src._t12 || src.closest('.t12')) return; const full = src.type === 'datetime-local';
    const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'), w = document.createElement('span');
    w.className = `t12 ${full ? '' : 't12-only'} ${src.classList.contains('input-sm') ? 'sm' : ''}`; const label = (src.closest('.field') && src.closest('.field').querySelector('span') || {}).textContent || 'Time';
    w.innerHTML = PCRAed.mark(`${full ? `<input type="date" class="t12-d" aria-label="${U.esc(label)}: date">` : ''}<input type="text" class="t12-t" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="8" placeholder="--:--" aria-label="${U.esc(label)}: time"><span class="t12-ap" role="group" aria-label="AM or PM"><button type="button" tabindex="-1" data-ap="0">AM</button><button type="button" tabindex="-1" data-ap="1">PM</button></span>`);
    const D = w.querySelector('.t12-d'), T = w.querySelector('.t12-t'), B = [...w.querySelectorAll('[data-ap]')]; let hm = '', pm = false;
    src._t12 = w; src.before(w); w.append(src); src.classList.add('t12-src'); src.tabIndex = -1; src.setAttribute('aria-hidden', 'true');
    const face = () => { B.forEach(b => { const on = !!hm && (b.dataset.ap === '1') === pm; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); };
    const show = () => { const v = native.get.call(src), t = /(\d{2}:\d{2})/.exec(full ? v.slice(11) : v); hm = t ? t[1] : ''; if (hm) pm = +hm.slice(0, 2) >= 12; if (D && D.value !== v.slice(0, 10)) D.value = v.slice(0, 10); T.value = hm ? Time12.box(hm) : ''; w.classList.remove('bad'); face(); };
    const look = () => { [D, T].concat(B).forEach(x => { if (x) x.disabled = src.disabled || src.readOnly; }); w.classList.toggle('off', src.disabled || src.readOnly); w.title = src.title || ''; if (D) { D.min = src.min.slice(0, 10); D.max = src.max.slice(0, 10); } };
    const send = () => { const v = full ? (D.value && hm ? `${D.value}T${hm}` : '') : hm; if (v === native.get.call(src).slice(0, full ? 16 : 5)) return; native.set.call(src, v); src.dispatchEvent(new Event('input', { bubbles: true })); src.dispatchEvent(new Event('change', { bubbles: true })); };
    const take = () => { if (!T.value.trim()) { hm = ''; face(); w.classList.remove('bad'); return send(); } const t = Time12.parse(T.value.replace(/:\s*$/, ''), pm); w.classList.toggle('bad', !t); if (!t) return; hm = t; pm = +t.slice(0, 2) >= 12; T.value = Time12.box(t); face(); send(); };
    const half = to => { pm = to; if (hm) hm = Time12.parse(Time12.fmt(hm).slice(0, -3), pm); face(); send(); };
    Object.defineProperty(src, 'value', { configurable: true, get() { return native.get.call(this); }, set(v) { native.set.call(this, v); show(); } });
    ['input', 'change'].forEach(k => { src.addEventListener(k, show); [D, T].forEach(x => x && x.addEventListener(k, e => { e.stopPropagation(); if (k === 'change') { if (x === D) { if (D.value && !hm) { hm = '10:00'; pm = false; T.value = '10:00'; face(); } send(); } else take(); } })); });
    src.addEventListener('focus', () => (D || T).focus());
    // two parts, hour and minutes: the hour is done after two digits (or 3 … 9), then the minutes; a complete time counts at once
    const part = k => { const c = T.value.indexOf(':'); if (c < 0) return T.select(); T.setSelectionRange(k ? c + 1 : 0, k ? T.value.length : c); }, inHour = () => { const c = T.value.indexOf(':'); return c >= 0 && T.selectionEnd <= c; };
    let first = false; T.addEventListener('focus', () => { first = true; T.select(); });   // the first click takes the whole time (type 0520), the next one the hour or the minutes
    T.addEventListener('click', () => { if (first) { first = false; return T.select(); } if (T.selectionStart === T.selectionEnd && T.value.includes(':')) part(inHour() ? 0 : 1); });
    T.addEventListener('input', e => {
      if (e.inputType && !/^insert/.test(e.inputType)) return; const at = T.selectionStart, c = T.value.indexOf(':');
      if (c >= 0 && at <= c) { const h = T.value.slice(0, c).replace(/\D/g, ''); const m = T.value.slice(c + 1);
        if (h.length > 1 || /[2-9]/.test(h)) { T.value = `${h.slice(0, 2).padStart(2, '0')}:${m}`; part(1); if (/^\d\d$/.test(m)) { take(); part(1); } } return; }
      if (at !== T.value.length) return; const v = Time12.split(T.value); if (v !== T.value) T.value = v;
      if (/^\d\d:\d\d$/.test(v)) take();
    });
    T.addEventListener('keydown', e => {
      first = false;
      if (/^[apAP]$/.test(e.key) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (T.value.trim()) { const t = Time12.parse(T.value.replace(/[\s:]*([ap].*)?$/i, ''), /p/i.test(e.key)); if (t) hm = t; } half(/p/i.test(e.key)); if (hm) T.value = Time12.box(hm); }
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && hm) { e.preventDefault(); take(); const hr = inHour(), step = hr || e.shiftKey ? 60 : 15; let n = +hm.slice(0, 2) * 60 + +hm.slice(3); n = e.key === 'ArrowUp' ? Math.floor(n / step) * step + step : Math.ceil(n / step) * step - step; n = (n + 1440) % 1440; hm = `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; pm = n >= 720; T.value = Time12.box(hm); face(); send(); part(hr ? 0 : 1); }
      else if ((e.key === ':' || e.key === 'ArrowRight') && inHour() && (e.key === ':' || T.selectionStart !== T.selectionEnd)) { e.preventDefault(); part(1); }
      else if (e.key === 'ArrowLeft' && T.value.includes(':') && !inHour() && T.selectionEnd === T.value.length) { e.preventDefault(); part(0); }
      else if (e.key === ':' && T.value.includes(':')) e.preventDefault();
      else if (/^m$/i.test(e.key) && !e.ctrlKey && !e.metaKey) e.preventDefault();      // the m of “pm”
      else if (e.key === 'Enter') take();
    });
    w.addEventListener('click', e => { const b = e.target.closest('[data-ap]'); if (b) { e.preventDefault(); if (!b.disabled) half(B.some(x => !x.offsetParent) && b.classList.contains('on') ? !pm : b.dataset.ap === '1'); } });
    new MutationObserver(look).observe(src, { attributes: true, attributeFilter: ['disabled', 'readonly', 'min', 'max', 'title'] });
    show(); look();
  },
  start(root = document.body) {
    if (root._t12on) return; root._t12on = true; const q = 'input[type="datetime-local"]:not(.t12-src), input[type="time"]:not(.t12-src)', all = n => { if (n.nodeType !== 1) return; if (n.matches(q)) Time12.dress(n); else n.querySelectorAll(q).forEach(Time12.dress); };
    all(root); new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(all))).observe(root, { childList: true, subtree: true });
  }
};

const ASSET_V = '146';   // set by the build (cache-busting)

/* =====================================================================
   1. CONFIG & UTILITIES
   ===================================================================== */
const CONFIG = Object.assign({
  SUPABASE_URL: 'https://vvkyhhnoezbafqsjdejp.supabase.co',
  SUPABASE_KEY: 'sb_publishable_4RJUhEn8zbr9g82ZStqY-Q_7jKEO0sD',
  CHUNK_SIZE: 400,
  PDFJS: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  PDFJS_WORKER: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  APP_NAME: 'PRS · Premium Rental Solution'
}, (global && global.DW_CONFIG) || {});

const MONTHS = { jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, sept:9, oct:10, nov:11, dec:12,
  january:1, february:2, march:3, april:4, june:6, july:7, august:8, september:9, october:10, november:11, december:12 };
const MON_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const U = {
  // v94: the address an e-mail goes TO. A customer profile may hold an e-mail with digits typed after it because the
  // same address is already on another profile (e.g. "name@gmail.com1"): the digits after the domain are dropped when
  // sending. Profiles are not changed. Several addresses (";" or ",") and "Name <address>" are handled.
  emailTo(v) {
    return String(v == null ? '' : v).split(/[;,]/).map(part => part.trim()).filter(Boolean)
      .map(part => part.replace(/([^\s<>@]+@[^\s<>@]+\.[A-Za-z]{2,})[\s._-]*\d+\s*(?=>|$)/, '$1')).join(', ');
  },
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
const COLLATOR = new Intl.Collator(undefined, { numeric: true });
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
  call(fn, params) {
    if (Sync.wants(fn, params)) return Sync.call(fn, params || {}, this.token, (f, p) => this.rpc(f, p));   // v125: only what changed is sent
    return this.rpc(fn, Object.assign({ p_token: this.token }, params || {}));
  },
  /** Start a page without waiting for the server: the user saved at sign-in (refreshed on every page) is used at once,
   *  the session is confirmed in the background. Ended session → onFail(); permissions changed → the page reloads.
   *  First visit, or a saved copy older than 12 h → waits for the server as before. Returns the user (or null). */
  async fastSession(onFail) {
    const s = this.loadSession(); if (!s || !s.token) return null;
    this.token = s.token;
    const keep = !!(function () { try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; } })();
    const sig = u => JSON.stringify(u ? [u.username, u.role, u.is_admin, u.perms, u.perms_custom, u.cc, u.dw_access, u.vc_access] : null);
    const fresh = this.rpc('dw_session', { p_token: s.token }).then(r => { const u = r && r.user; if (!u) throw new Error('no session'); this.saveSession(Object.assign({}, s, { user: u, userAt: Date.now() }), keep); return u; });
    if (s.user && s.user.username && s.userAt && Date.now() - s.userAt < 12 * 3600 * 1000) {
      fresh.then(u => { if (sig(u) !== sig(s.user)) location.reload(); }).catch(e => { if (!/connection|reach/i.test(e.message || '')) { this.clearSession(); if (onFail) onFail(); } });
      return s.user;
    }
    try { return await fresh; } catch (e) { return null; }
  },
  // Called when the server says the session has ended (each page may replace it)
  onExpired() { API.clearSession(); location.replace(PCR_ROOT() + '?expired=1'); },
  saveSession(s, remember) {
    Cache.shut = false;
    try {
      const v = JSON.stringify(s);
      (remember ? localStorage : sessionStorage).setItem(STORE_KEY, v);
      (remember ? sessionStorage : localStorage).removeItem(STORE_KEY);
    } catch (e) { /* storage unavailable */ }
  },
  loadSession() {
    try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  },
  clearSession() { try { localStorage.removeItem(STORE_KEY); sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ } try { Cache.clear(); } catch (e) { /* */ } }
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
    el.innerHTML = PCRAed.mark(`${icon(ic)}<div>${PCRAed.mark(U.esc(msg))}${sub ? `<small>${PCRAed.mark(U.esc(sub))}</small>` : ''}</div>`);
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms);
  },
  ok(m, s) { this.show(m, 'success', s); }, err(m, s) { this.show(m, 'error', s, 6500); }, warn(m, s) { this.show(m, 'warn', s, 5500); }
};

/* ---------- Cache: big lists kept in the browser (IndexedDB), per signed-in user ---------- */
const Cache = {
  _db: null,
  db() {
    if (this._db) return this._db;
    this._db = new Promise((res, rej) => { try { const r = indexedDB.open('prs-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
    this._db.catch(() => { this._db = null; });
    return this._db;
  },
  async get(key) { try { const db = await this.db(); return await new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); } catch (e) { return undefined; } },
  shut: false,   // signed out on this page: nothing more is written down
  async set(key, val) { if (this.shut) return; try { const db = await this.db(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(val, key); t.oncomplete = res; t.onerror = res; t.onabort = res; }); } catch (e) { /* no storage: works without the cache */ } },
  async del(key) { try { const db = await this.db(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(key); t.oncomplete = res; t.onerror = res; }); } catch (e) { /* */ } },
  /** all cached lists go when the user signs out */
  async clear() { this.shut = true; try { const db = await this.db(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = res; t.onerror = res; }); } catch (e) { /* */ } }
};

/* ---------- Sync (v125, SQL_089): large lists are asked for through prs_sync, which answers only with what is new ---------- */
// The server works the list out again every time (same function, same permissions), cuts it into small blocks and leaves out the
// blocks this browser already holds. Here the list is put together again, exactly as the function gives it. Pages do not notice.
// The blocks are kept in the browser (IndexedDB) per user, and go at sign-out. Without SQL_089 or without storage: as before.
const Sync = {
  // reading functions whose answer can be large; [names of values that differ on every call] are left out of the key
  FN: { cu_index_page: 0, cu_index_delta: ['p_since'], cu_ext_summary: 0, cu_rental_stats: 0, cu_archived: 0, cu_events: 0, cu_offers: 0, cu_doc_inbox: 0,
    dw_get_dataset: 0, dw_get_cardoo: 0, dw_prs_waivers: 0, dw_notifications: ['p_since'], dw_list_batches: 0, dw_get_activity: 0, dw_get_changes: 0, prs_list_users: 0, prs_activity: 0,
    ra_agreements_list: 0, ra_reservations_list: 0, ra_deposits_list: 0, ra_pay_inbox: 0, ra_quote_list: 0, ra_dashboard: 0, ra_reminders: 0, ra_renewal_board: 0, ra_timeline: 0, ra_link_candidates: 0,
    vc_bootstrap: 0, vc_maint_data: 0, vc_work_orders: 0, vc_recent_events: 0, vc_reg_cards: 0, vc_reg_rentals_get: 0, vc_fines_summary: 0, vc_ins_emails: 0, vc_service_history_all: 0, vc_rta_open: 0, vc_maint_messages: 0,
    tr_list: 0, tr_followups: 0, tr_fu_list: 0, tr_np_list: 0, tr_invoices: 0, tr_cy_send_list: 0, tb_parking_list: 0,
    cc_query: 0, cc_refunds_list: 0, cc_refund_inbox: 0, tr_robot_status: 0, cc_refund_moves: 0, cc_refund_bank_matches: 0, cc_refund_date_checks: 0, cc_prs_overview: 0, cc_prs_received: 0, cc_day_refunds: 0, cc_recon_reviews: 0,
    ap_staff_list: 0, ap_att_grid: 0, ap_day: 0, ap_dashboard: 0, ap_payroll_get: 0, ap_year_calendar: 0, ap_bill_list: 0, ap_audit: 0, ap_month_pay: 0 },
  KEEP: 60, off: false, slow: {},
  wants(fn, p) {
    if (this.off || !(fn in this.FN) || this.slow[fn]) return false;
    if (fn === 'cc_query') { const q = (p && p.p_req) || {}; if ((q.op || 'select') !== 'select') return false; }
    const f = (p && p.p_f) || {}; if (f.q || (p && p.p_q)) return false;                                   // a typed search: small and never the same
    return !(p && Array.isArray(p.p_ids) && p.p_ids.length > 50);
  },
  key(fn, p) {
    const skip = this.FN[fn] || [], st = v => Array.isArray(v) ? v.map(st) : v && typeof v === 'object' ? Object.keys(v).sort().map(k => [k, st(v[k])]) : v;
    const s = API.loadSession(); return `sy:${(s && s.user && s.user.username) || ''}:${fn}:${JSON.stringify(st(Object.fromEntries(Object.entries(p).filter(([k, v]) => !skip.includes(k) && v !== undefined))))}`;
  },
  rows(b) { return b.k ? b.r.map(r => { const o = {}; b.k.forEach((k, i) => { o[k] = r[i]; }); return o; }) : b.r; },
  /** the answer put together from the blocks; values are copied, because pages change them */
  build(r, blocks) {
    const out = new Map(Object.entries(r.s));
    Object.entries(r.n).forEach(([k, h]) => {
      if (Array.isArray(h)) { const a = []; h[1].forEach(id => { const b = blocks[id]; if (!b) throw new Error('SYNC_GAP'); this.rows(b).forEach(x => a.push(x)); }); out.set(k, a); }
      else { if (!blocks[h]) throw new Error('SYNC_GAP'); out.set(k, blocks[h].v); }
    });
    const enc = new TextEncoder(), len = new Map([...out.keys()].map(k => [k, enc.encode(k).length]));
    const o = {}; [...out.keys()].sort((a, b) => len.get(a) - len.get(b) || (a < b ? -1 : 1)).forEach(k => { o[k] = out.get(k); });   // same order of names as the database gives
    return r.w ? o.x : o;
  },
  async call(fn, params, token, rpc) {
    const direct = () => rpc(fn, Object.assign({ p_token: token }, params));
    const key = this.key(fn, params), kept = await Cache.get(key);
    let r, old = null; try { old = typeof kept === 'string' ? JSON.parse(kept) : null; } catch (e) { /* unreadable: asked for again */ }
    if (!old || !old.n || !old.b) old = { n: {}, b: {} };
    try { r = await rpc('prs_sync', { p_token: token, p_fn: fn, p_args: params, p_have: Object.values(old.n).map(h => (Array.isArray(h) ? h[0] : h)).concat(Object.keys(old.b)) }); }
    catch (e) {
      const m = e.message || '';
      if (/not set up yet|schema cache|prs_sync/i.test(m)) { this.off = true; return direct(); }              // SQL_089 has not been run
      if (/statement timeout|canceling statement|cannot be read this way/i.test(m)) { this.slow[fn] = true; return direct(); }
      throw e;
    }
    if (!r || !r.n || !r.b || !r.s) return direct();
    // the block lists the server left out ("the same as you have") come from the kept copy
    const n = {}; let gap = false;
    Object.entries(r.n).forEach(([k, h]) => { if (typeof h === 'string' && h[0] === 'L') { const o = Object.values(old.n).find(x => Array.isArray(x) && x[0] === h); if (o) n[k] = o; else gap = true; } else n[k] = h; });
    const all = Object.assign({}, old.b, r.b);
    let out; try { if (gap) throw new Error('SYNC_GAP'); out = this.build({ w: r.w, s: r.s, n }, all); } catch (e) { await Cache.del(key); return direct(); }
    if (Object.keys(r.b).length || JSON.stringify(n) !== JSON.stringify(old.n)) {
      const b = {}; Object.values(n).forEach(h => (Array.isArray(h) ? h[1] : [h]).forEach(id => { b[id] = all[id]; }));    // blocks no longer used are dropped
      if (Object.keys(n).length) this.keep(key, { n, b });
    }
    return out;
  },
  /** write it down (a copy: the page may already be changing the values) and keep only the newest lists */
  keep(key, v) {
    let txt; try { txt = JSON.stringify(v); } catch (e) { return; }
    this.q = (this.q || Promise.resolve()).then(async () => {
      await Cache.set(key, txt);
      const l = (await Cache.get('sy#') || []).filter(k => k !== key); l.push(key);
      while (l.length > this.KEEP) await Cache.del(l.shift());
      await Cache.set('sy#', l);
    }).catch(() => { /* no storage */ });
  }
};

/* ---------- Files: kept in the private Storage bucket (SQL_041 + Edge Function prs-files) ---------- */
// A reading function (ra_att_get, cu_doc_file, …) returns the bytes (file still in the database) or
// { storage: { ticket } } (file in Storage). Files.bytes() handles both.
const Files = {
  fn() { return CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/prs-files'; },
  async post(body) {
    let r; try { r = await fetch(this.fn(), { method: 'POST', headers: { 'content-type': 'application/json', apikey: CONFIG.SUPABASE_KEY }, body: JSON.stringify(body) }); }
    catch (e) { throw new Error('The file service cannot be reached. Check your connection.'); }
    let j = {}; try { j = await r.json(); } catch (e) { /* */ }
    if (!r.ok || j.error) throw new Error(r.status === 404 ? 'The file service (Edge Function prs-files) is not deployed yet.' : (j.error || `File service error (${r.status})`));
    return j;
  },
  b64(s) { const b = atob(String(s || '').replace(/\s+/g, '')), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i += 1) u[i] = b.charCodeAt(i); return u; },
  /** the bytes of a file returned by a reading function: field = where the base64 is when still in the database */
  async bytes(res, field) {
    if (res && res.storage && res.storage.ticket) {
      const { url } = await this.post({ action: 'url', ticket: res.storage.ticket });
      const r = await fetch(url); if (!r.ok) throw new Error('The file could not be downloaded. Open it again.');
      return new Uint8Array(await r.arrayBuffer());
    }
    if (!res || res[field] == null) throw new Error('The file is not available.');
    return this.b64(res[field]);
  },
  /** move waiting files to Storage (after an upload, and now and then in the background). opts: { key, force, rounds } */
  sweep(opts = {}) {
    const k = 'prs_sweep_at'; let last = 0; try { last = +localStorage.getItem(k) || 0; } catch (e) { /* */ }
    if (!opts.force && Date.now() - last < 10 * 60 * 1000) return Promise.resolve(null);
    try { localStorage.setItem(k, String(Date.now())); } catch (e) { /* */ }
    // v87: the result is kept (Users & Access → File storage shows it); an administrator is told once a day when files
    // cannot move, instead of the error being hidden
    const keep = v => { try { localStorage.setItem('prs_sweep_last', JSON.stringify(Object.assign({ at: new Date().toISOString() }, v))); } catch (e) { /* */ } };
    return this.post({ action: 'sweep', token: opts.key ? null : (API.token || (API.loadSession() || {}).token || null), key: opts.key || null, rounds: opts.rounds || 1 })
      .then(r => { keep({ ok: !(r.failed > 0 && !r.moved), moved: r.moved || 0, failed: r.failed || 0, left: r.left || 0, error: (r.errors || [])[0] || '' }); return r; })
      .catch(e => { keep({ ok: false, error: e.message });
        let admin = false; try { admin = !opts.key && Perms.isAdmin(API.loadSession() && API.loadSession().user || {}); } catch (x) { /* */ }
        let told = 0; try { told = +localStorage.getItem('prs_sweep_told') || 0; } catch (x) { /* */ }
        if (admin && Date.now() - told > 20 * 3600 * 1000 && global.PCR && global.PCR.Toast) {
          try { localStorage.setItem('prs_sweep_told', String(Date.now())); } catch (x) { /* */ }
          global.PCR.Toast.warn('Uploaded files are not moving to Storage', `${e.message} — see Users & Access → File storage.`);
        }
        return null; });
  }
};

/* ---------- skeletons: something is always moving while data loads ---------- */
const Skel = {
  /** lines of skeleton bars: Skel.lines(3) or Skel.lines([44, 18, 18]) (heights in px) */
  lines(n, h = 16) { const a = Array.isArray(n) ? n : Array.from({ length: n }, () => h); return a.map((x, i) => `<div class="skeleton" style="height:${x}px;${i ? 'margin-top:8px;' : ''}${i === a.length - 1 && a.length > 1 ? 'width:62%' : ''}"></div>`).join(''); },
  /** a panel: title bar + lines */
  panel(n = 3) { return `<div class="sk-panel"><div class="skeleton" style="height:12px;width:34%"></div>${Skel.lines(n, 14).replace(/margin-top:8px;/g, 'margin-top:10px;')}</div>`; },
  /** a grid of tiles (files, cards) */
  tiles(n = 4) { return `<div class="sk-tiles">${Array.from({ length: n }, () => '<div class="skeleton sk-tile"></div>').join('')}</div>`; },
  /** a table: header + rows */
  table(rows = 6) { return `<div class="sk-table"><div class="skeleton" style="height:14px;width:100%"></div>${Array.from({ length: rows }, () => '<div class="skeleton" style="height:28px;margin-top:10px"></div>').join('')}</div>`; }
};

/* ---------- file viewer: opens at once with a skeleton, the file fills in when it arrives ---------- */
// FileView.open({ title, sub, name, mime, thumb, load: async () => Blob | { blob } | { url, mime } })
const FileView = {
  cache: new Map(),
  async open(o) {
    const key = o.key, isImg = /^image\//.test(o.mime || '') || (!o.mime && o.thumb), isPdf = /pdf/.test(o.mime || '');
    const m = Modal.open({ title: o.title || 'File', sub: o.sub || '', size: 'wide fv-modal',
      body: `<div class="fv-stage ${isPdf ? 'is-pdf' : ''}">${o.thumb ? `<img class="fv-ph" src="${o.thumb}" alt="">` : ''}<div class="skeleton fv-sk"></div><div class="fv-msg"><span class="fv-spin"></span>Loading ${U.esc(o.name || 'file')}…</div></div>`,
      foot: `<button class="btn" data-close>Close</button><a class="btn btn-primary fv-dl" aria-disabled="true">${icon('download')}Download</a>` });
    const stage = m.querySelector('.fv-stage'), dl = m.querySelector('.fv-dl');
    let url, mime = o.mime;
    try {
      if (key != null && FileView.cache.has(key)) ({ url, mime } = FileView.cache.get(key));
      else {
        const r = await o.load(); const blob = r instanceof Blob ? r : r && r.blob;
        if (blob) { url = URL.createObjectURL(blob); mime = blob.type || mime; } else { url = r.url; mime = r.mime || mime; }
        if (key != null) FileView.cache.set(key, { url, mime });
      }
    } catch (e) { if (stage.isConnected) stage.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${U.esc(e.message || 'The file could not be opened.')}</span></div>`); return; }
    if (!stage.isConnected) return;                      // closed while loading
    dl.href = url; dl.download = o.name || 'file'; dl.removeAttribute('aria-disabled');
    if (/^image\//.test(mime || '')) {
      const img = new Image(); img.className = 'fv-img'; img.alt = o.name || '';
      img.onload = () => { stage.classList.add('ready'); stage.querySelectorAll('.fv-sk,.fv-msg').forEach(x => x.remove()); };
      img.onerror = () => { stage.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>The photo could not be shown — use Download.</span></div>`); };
      img.src = url; stage.appendChild(img);
    } else if (/pdf/.test(mime || '')) {
      const f = document.createElement('iframe'); f.className = 'fv-pdf'; f.title = o.name || 'PDF';
      f.onload = () => { stage.classList.add('ready'); stage.querySelectorAll('.fv-sk,.fv-msg,.fv-ph').forEach(x => x.remove()); };
      f.src = url; stage.appendChild(f); setTimeout(() => f.onload && f.onload(), 2500);
    } else {
      stage.classList.add('ready'); stage.innerHTML = PCRAed.mark(`<div class="fv-other">${icon('file')}<b>${U.esc(o.name || 'File')}</b><small class="muted">This file type opens in its own program — use Download.</small></div>`);
    }
  }
};

/* ---------- modal ---------- */
const Modal = {
  open({ title, sub = '', body = '', foot = '', size = '', onOpen }) {
    // v104: a fresh dialog element each time — listeners added to the previous dialog (m.addEventListener in onOpen)
    // must never fire in the next one (an old Receive payment dialog could otherwise post its own lines again)
    const old = $('#modal'), m = old.cloneNode(false); Object.keys(m.dataset).forEach(k => { delete m.dataset[k]; }); old.replaceWith(m);   // v141: without the marks of the dialog before
    m.className = 'modal ' + size;
    m.innerHTML = PCRAed.mark(`<div class="m-head"><div><h3>${PCRAed.mark(title, { label: true })}</h3>${sub ? `<p>${PCRAed.mark(sub)}</p>` : ''}</div><button class="icon-btn ghost" data-close>${icon('x')}</button></div>
      <div class="m-body">${PCRAed.mark(body)}</div>${foot ? `<div class="m-foot">${PCRAed.mark(foot)}</div>` : ''}`);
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
    chart: ['https://cdn.jsdelivr.net/npm/chart.js@4.4.6/dist/chart.umd.min.js'],
    pdflib: [ROOT + 'assets/vendor/pdf-lib/pdf-lib.min.js?v=1.17.1']      // self-hosted: registration cards
  },
  ready: { xlsx: () => !!global.XLSX, pdf: () => !!(global.jspdf && global.jspdf.jsPDF && global.jspdf.jsPDF.API.autoTable), chart: () => !!global.Chart, pdflib: () => !!(global.PDFLib && global.PDFLib.PDFDocument) },
  pending: {},
  script(url) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = url; s.async = false;
      s.onload = () => { if (/jspdf/.test(url)) PCRAed.pdf(); res(); };   // v146: PDF documents draw the Dirham symbol
      s.onerror = () => rej(new Error('Could not load ' + url)); document.head.appendChild(s);
    });
  },
  load(...names) {
    const jobs = names.map(n => {
      if (Libs.ready[n] && Libs.ready[n]()) return Promise.resolve();
      if (!Libs.pending[n]) Libs.pending[n] = Libs.src[n].reduce((p, u) => p.then(() => Libs.script(u)), Promise.resolve()).catch(e => { Libs.pending[n] = null; throw e; });
      return Libs.pending[n];
    });
    if (names.includes('pdf')) jobs.push(Brand.loadLogo());   // logo for PDF headers
    return Promise.all(jobs);
  }
};

/* =====================================================================
   Prefs (v79) — settings of the signed-in user, kept in the database (dw.user_prefs): e.g. the sort column of
   every table, so each user finds their tables sorted the way they left them, on any computer.
   ===================================================================== */
const Prefs = {
  map: null, pending: null, timers: {},
  load() {
    if (this.map) return Promise.resolve(this.map);
    if (this.pending) return this.pending;
    if (!API.token) return Promise.resolve({});
    this.pending = API.call('dw_prefs_get', {}).then(r => { this.map = r || {}; return this.map; }).catch(() => { this.map = {}; return this.map; });
    return this.pending;
  },
  get(k) { return this.map ? this.map[k] : undefined; },
  set(k, v) {
    if (!this.map) this.map = {};
    this.map[k] = v;
    if (!API.token) return;
    clearTimeout(this.timers[k]);
    this.timers[k] = setTimeout(() => { API.call('dw_pref_set', { p_key: k, p_value: v }).catch(() => null); }, 500);
  }
};

/* v119 · every vehicle of a contract (or of a customer) in one compact table: km and fuel out / in, from – to, reason, status, km used
   and km a day, with the totals. Rows come from the database (ra.segments): km a day = km used ÷ days with that car (at least 1). */
function vehicleUse(list, { contract = false, href = '' } = {}) {
  const esc = U.esc, dmyhm = s => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : ''; };
  const k = v => (v == null ? '—' : Number(v).toLocaleString('en-US')), used = list.filter(x => x.used != null && x.used >= 0), tot = used.reduce((s, x) => s + Number(x.used), 0), days = used.reduce((s, x) => s + Number(x.days || 0), 0), avg = days > 0 ? Math.round(tot / Math.max(days, 1)) : null, top = Math.max(1, ...used.map(x => Number(x.avg) || 0));
  const dt = v => (v ? `${dmyhm(v).slice(0, 10)}<small>${dmyhm(v).slice(10).trim()}</small>` : '—');
  return `<div class="ux-kpi">${[['Vehicles', list.length], ['Total km used', k(tot)], ['Days', days ? (days < 1 ? 'under 1' : Math.round(days)) : '—'], ['Average km / day', avg == null ? '—' : k(avg)], ['Per month (30 days)', avg == null ? '—' : k(avg * 30)]].map(([a, b]) => `<span><small>${a}</small><b>${b}</b></span>`).join('')}</div>
    <div class="ux-w"><table class="ux"><thead><tr>${contract ? '<th rowspan="2">Contract</th>' : ''}<th rowspan="2">Vehicle</th><th colspan="2">Km</th><th colspan="2">Fuel</th><th rowspan="2">From</th><th rowspan="2">To</th><th rowspan="2">Reason</th><th rowspan="2">Status</th><th rowspan="2" class="r">Used km</th><th rowspan="2" class="r">Avg / day</th></tr><tr><th>Out</th><th>In</th><th>Out</th><th>In</th></tr></thead>
      <tbody>${list.map(x => `<tr>${contract ? `<td>${x.source === 'prs' && href ? `<a class="ux-lk" href="${href}${x.agreement_id}/vehicle" target="_blank" rel="noopener">${esc(x.agreement_no)}</a>` : x.source === 'prs' ? `<button type="button" class="ux-lk" data-goagr="${x.agreement_id}">${esc(x.agreement_no)}</button>` : `<b class="mono">${esc(x.agreement_no || '—')}</b><small>Caryaati</small>`}</td>` : ''}<td><span class="ra-plate">${esc(x.plate || '')}</span><small>${esc(x.vehicle || '')}</small></td>
        <td class="n">${k(x.km_out)}</td><td class="n">${x.km_in != null ? k(x.km_in) : x.km_now != null ? `<span title="Last mileage known, ${dmyhm(x.at_now)}">${k(x.km_now)}<small>${dmyhm(x.at_now).slice(0, 5)}</small></span>` : '—'}</td><td class="n">${x.fuel_out != null ? x.fuel_out + '%' : '—'}</td><td class="n">${x.fuel_in != null ? x.fuel_in + '%' : '—'}</td>
        <td>${dt(x.from)}</td><td>${x.to ? dt(x.to) : x.expected ? `<span class="muted">exp. ${dt(x.expected)}</span>` : '—'}</td><td class="ux-r" title="${esc([x.reason, x.damage].filter(Boolean).join(' · '))}">${esc(x.reason || '')}${x.damage ? `<small>${esc(x.damage)}</small>` : ''}</td>
        <td><span class="chip sm ${x.status === 'active' ? 't-blue' : x.status === 'cancelled' ? 't-slate' : 't-teal'}">${{ active: 'Active', closed: 'Closed', cancelled: 'Cancelled' }[x.status] || esc(x.status)}</span></td>
        <td class="n r"><b>${x.used != null && x.used >= 0 ? k(x.used) : '—'}</b>${x.days != null ? `<small>${x.days < 1 ? 'under 1 day' : U.plural(Math.round(x.days), 'day')}</small>` : ''}</td><td class="n r"><b>${x.avg != null ? k(x.avg) : '—'}</b>${x.avg != null ? `<i class="ux-b" style="width:${Math.round(Number(x.avg) / top * 100)}%"></i>` : ''}</td></tr>`).join('')}</tbody>
      ${list.length > 1 ? `<tfoot><tr><td colspan="${contract ? 10 : 9}">Total · ${used.length < list.length ? `${used.length} of ${list.length} vehicles with a known mileage` : U.plural(list.length, 'vehicle')}</td><td class="n r">${k(tot)}<small>${days < 1 ? 'under 1 day' : U.plural(Math.round(days), 'day')}</small></td><td class="n r">${avg == null ? '—' : k(avg)}</td></tr></tfoot>` : ''}</table></div>`;
}

/* =====================================================================
   Service (v116) — the ONE service rule of PRS (the database has the same one: vc.service_calc).
   Next service − mileage = km left:  more than the alert → not due · 1…alert → due soon · 0 → due now · below 0 → overdue.
   No next service → "Set schedule"; no mileage → "No mileage yet" (never shown as "not due"). v118: a new car gets the first service (10,000 km) by itself.
   ===================================================================== */
const Service = {
  ALERT: 1500, INTERVAL: 10000,
  META: { ok: ['Not due', 'green'], soon: ['Due soon', 'amber'], due: ['Due now', 'orange'], over: ['Overdue', 'rose'], setup: ['Set schedule', 'slate'], nokm: ['No mileage yet', 'sky'] },
  calc(km, next, alert) {
    const n = v => (v === '' || v == null || !Number.isFinite(+v) ? null : Math.round(+v)), k = n(km), x = n(next), al = n(alert) == null ? Service.ALERT : n(alert);
    if (!x || x <= 0) return { state: 'setup', left: null };
    if (!k || k <= 0) return { state: 'nokm', left: null, next: x };   // v118: a new car — the first service is planned (10,000 km)
    const left = x - k;
    return { left, state: left < 0 ? 'over' : left === 0 ? 'due' : left <= al ? 'soon' : 'ok' };
  },
  isDue: s => !!s && ['soon', 'due', 'over'].includes(s.state),
  /** "1,200 km left" · "service due now" · "overdue by 850 km" */
  text(s) {
    const k = n => Number(n).toLocaleString('en-US');
    return s.state === 'over' ? `Overdue by ${k(-s.left)} km` : s.state === 'due' ? 'Service due now' : s.state === 'soon' ? `Nearly due · ${k(s.left)} km left` : s.state === 'ok' ? `Not due · ${k(s.left)} km left`
      : s.state === 'nokm' ? `No mileage yet · service at ${k(s.next)} km` : 'Service schedule not set';
  },
  chip(s, long) { const m = Service.META[s.state]; return `<span class="chip sm t-${m[1]} svc-chip" title="${Service.text(s)}">${long ? Service.text(s) : m[0]}</span>`; }
};

/* =====================================================================
   Contact (v118) — the number / e-mail a message really goes to.
   A profile may hold a mobile with a digit typed after it (the same number is already on another profile): that is not a
   WhatsApp number. Before every message the number is checked; a wrong one is shown with the extra digit marked, can be
   corrected on the spot and saved to the customer as the WhatsApp number (the mobile of the profile stays as it is).
     Contact.phone(n)                → { ok, num, fix, why, extra }
     Contact.whatsapp({number, customerId, name, email, where}) → Promise<digits | null>   (asks only when it is wrong)
     Contact.email({email, customerId, name, where})            → Promise<address | null>
     Contact.attach(input, {kind(), customerId, name, where})   → live check under a "To" field of a message dialog
   ===================================================================== */
const Contact = {
  // country code → digits after it
  LEN: { 971: [9, 8], 966: [9], 974: [8], 973: [8], 968: [8], 965: [8], 967: [9], 962: [9], 961: [7, 8], 963: [9], 964: [10], 970: [9], 972: [9], 98: [10], 90: [10], 93: [9], 92: [10], 91: [10], 880: [10], 94: [9], 977: [10], 960: [7],
    63: [10], 62: [9, 10, 11, 12], 60: [9, 10], 65: [8], 66: [9], 84: [9], 95: [8, 9, 10], 852: [8], 853: [8], 886: [9], 86: [11], 81: [10], 82: [9, 10], 61: [9], 64: [8, 9, 10], 1: [10], 7: [10], 20: [10], 27: [9], 212: [9], 213: [9], 216: [8], 218: [9],
    234: [10], 233: [9], 254: [9], 256: [9], 255: [9], 251: [9], 249: [9], 252: [8, 9], 221: [9], 225: [10], 237: [9], 250: [9], 260: [9], 263: [9], 230: [8], 44: [10], 353: [9], 33: [9], 49: [10, 11], 39: [9, 10], 34: [9], 351: [9], 31: [9], 32: [9], 41: [9], 43: [10, 11, 12, 13],
    45: [8], 46: [9], 47: [8], 358: [8, 9, 10], 48: [9], 420: [9], 421: [9], 36: [9], 40: [9], 30: [10], 357: [8], 356: [8], 359: [8, 9], 370: [8], 371: [8], 372: [7, 8], 380: [9], 375: [9], 381: [8, 9], 382: [8], 383: [8], 385: [8, 9], 386: [8], 387: [8, 9], 389: [8], 355: [9], 373: [8],
    374: [8], 994: [9], 995: [9], 992: [9], 993: [8], 996: [9], 998: [9], 55: [10, 11], 52: [10], 54: [10, 11], 57: [10], 56: [9], 51: [9], 58: [10] },
  digits: v => String(v == null ? '' : v).replace(/\D/g, ''),
  /** "971501234567" → { cc: '971', no: '501234567' } (cc '' when the country is not known) */
  split(d) { d = Contact.digits(d); for (const n of [3, 2, 1]) { const cc = d.slice(0, n); if (Contact.LEN[cc]) return { cc, no: d.slice(n) }; } return { cc: '', no: d }; },
  show(d) {
    d = Contact.digits(d); if (!d) return ''; const { cc, no } = Contact.split(d);
    if (cc === '971' && no.length >= 9) return `+971 ${no.slice(0, 2)} ${no.slice(2, 5)} ${no.slice(5)}`;
    return cc ? `+${cc} ${no.replace(/(\d{2,3})(?=(\d{3,4})+$)/g, '$1 ').trim()}` : '+' + d;
  },
  phone(v) {
    let d = Contact.digits(v), extra = '';
    const bad = (why, fix) => ({ ok: false, num: d, fix: fix || '', why, extra });
    if (!d) return bad('No number');
    if (d.startsWith('00')) d = d.slice(2);
    if (/^0?5\d{8}$/.test(d)) d = '971' + d.slice(-9);                                    // 050 123 4567 · 50 123 4567
    else if (/^05\d{9,11}$/.test(d)) { extra = d.slice(10); d = '971' + d.slice(1); return bad(Contact.tooMany(extra), d.slice(0, 12)); }
    else if (/^97105\d{8}$/.test(d)) d = '971' + d.slice(4);                              // +971 050 …
    else if (/^5\d{9}$/.test(d)) { extra = d.slice(9); return bad(Contact.tooMany(extra), '971' + d.slice(0, 9)); }
    if (/^971(00)?(?!0)(\d{10,13})$/.test(d) && d.length > 12) {                          // the country code typed twice, or another country after +971
      const r2 = d.replace(/^971(00)?/, ''), x2 = Contact.split(r2); if (x2.cc && x2.cc !== '7' && Contact.LEN[x2.cc].includes(x2.no.length) && (x2.cc !== '971' || /^5/.test(x2.no)) && !/^5/.test(r2)) return bad(x2.cc === '971' ? 'The country code is typed twice' : '+971 in front of a foreign number', r2);
    }
    if (d.startsWith('0')) return bad('The country code is missing');
    const { cc, no } = Contact.split(d), len = Contact.LEN[cc];
    if (/^(\d)\1+$/.test(no) || /^0+$/.test(no)) return bad('Not a real number');
    if (!cc) return d.length >= 8 && d.length <= 15 ? { ok: true, num: d, fix: '', why: '', extra: '' } : bad(d.length > 15 ? 'Too many digits' : 'Too short');
    const valid = n => len.includes(n.length) && (cc !== '971' || (n.length === 9 ? /^5/.test(n) : /^[2-9]/.test(n)));
    if (valid(no)) return { ok: true, num: d, fix: '', why: '', extra: '', land: cc === '971' && no.length === 8 };
    if (cc.length > 1 && no.startsWith(cc) && valid(no.slice(cc.length))) return bad('The country code is typed twice', no);   // +966 966 553 145 145
    const max = Math.max(...len), min = Math.min(...len);
    if (no.length > max) {
      const f = no.slice(0, cc === '971' ? 9 : max); extra = no.slice(f.length);
      if (cc !== '971' && no.startsWith('0') && valid(no.slice(1))) { extra = ''; return bad('There is a 0 after the country code', cc + no.slice(1)); }
      return bad(Contact.tooMany(extra), extra.length <= 4 && valid(f) ? cc + f : '');
    }
    return bad(no.length < min ? `${min - no.length} digit${min - no.length === 1 ? '' : 's'} missing` : cc === '971' ? 'A UAE mobile starts with 5' : 'The length is not right');
  },
  tooMany: x => `${x.length} digit${x.length === 1 ? '' : 's'} too many at the end`,
  mail(v) { const e = U.emailTo(v); return { ok: !!e && e.split(', ').every(x => /^[^\s@<>]+@[^\s@<>]+\.[A-Za-z]{2,}$/.test(x.replace(/^.*<([^>]+)>\s*$/, '$1'))), value: e }; },
  html(d, r) { r = r || Contact.phone(d); const n = r.num || Contact.digits(d); return r.extra ? `${U.esc(Contact.show(n.slice(0, -r.extra.length)))}<mark class="ct-x">${U.esc(r.extra)}</mark>` : U.esc(Contact.show(n) || '—'); },
  get(o) { return API.call('cu_contact_get', { p_data: { customer_id: o.customerId || null, mobile: Contact.digits(o.number), email: o.email || null, name: o.name || null } }).catch(() => null); },
  async save(o, p) {
    const d = { customer_id: o.customerId || null, name: o.name || null, mobile: Contact.digits(o.number), old_email: o.oldEmail || o.email || null, where: o.where || '' };
    if (p.whatsapp) { const x = Contact.split(p.whatsapp); d.whatsapp_cc = x.cc || x.no.slice(0, 3); d.whatsapp_no = x.cc ? x.no : x.no.slice(3); }
    if (p.email) d.email = p.email;
    const r = await API.call('cu_contact_save', { p_data: d });
    Toast.ok(p.whatsapp ? 'WhatsApp number saved' : 'E-mail address saved', r.saved === 'profile' ? 'In the customer’s profile. The mobile number of the profile was not changed.' : 'Used from now on for this customer.');
    document.dispatchEvent(new CustomEvent('pcr:contact', { detail: Object.assign({ name: o.name }, r) }));
    return r;
  },
  /** the number to use; a correction that was saved before is used without asking. null = cancelled */
  async whatsapp(o) {
    const r = Contact.phone(o.number); if (r.ok) return r.num;
    const c = await Contact.get(o);
    for (const n of c ? [c.fix_whatsapp, c.whatsapp, c.mobile] : []) { const x = n && Contact.phone(n); if (x && x.ok) return x.num; }
    return Contact.ask('whatsapp', o, c);
  },
  async email(o) {
    const r = Contact.mail(o.email); if (r.ok) return r.value;
    const c = await Contact.get(o);
    for (const n of c ? [c.fix_email, c.email] : []) { const x = n && Contact.mail(n); if (x && x.ok) return x.value; }
    return Contact.ask('email', o, c);
  },
  ask(kind, o, c) {
    return new Promise(res => {
      const wa = kind === 'whatsapp', r = wa ? Contact.phone(o.number) : null, dlg = document.createElement('dialog'); let out = null;
      dlg.className = 'ct-dlg';
      const canSave = c && c.can_save && (c.customer_id || o.name);
      dlg.innerHTML = PCRAed.mark(`<form method="dialog"><div class="ct-h"><span class="ct-ic">${icon(wa ? 'whatsapp' : 'mail')}</span><div><b>${wa ? (Contact.digits(o.number) ? 'Wrong WhatsApp number' : 'No WhatsApp number') : o.email ? 'Wrong e-mail address' : 'No e-mail address'}</b><small>${U.esc(o.name || (c && c.name) || 'Customer')}</small></div><button type="button" class="icon-btn ghost" data-x aria-label="Close">${icon('x')}</button></div>
        ${wa ? (Contact.digits(o.number) ? `<div class="ct-bad"><span class="mono">${Contact.html(o.number, r)}</span><em>${U.esc(r.why)}</em></div>` : '') : o.email ? `<div class="ct-bad"><span class="mono">${U.esc(o.email)}</span><em>not a valid address</em></div>` : ''}
        <label class="field"><span>${wa ? 'Correct number, with the country code' : 'Correct e-mail address'}</span><input class="input ${wa ? 'mono' : ''}" name="v" ${wa ? 'inputmode="tel" placeholder="+971 5X XXX XXXX"' : 'type="text" placeholder="name@example.com"'} autocomplete="off" value="${U.esc(wa ? Contact.show(r.fix) : '')}"></label>
        <div class="ct-st" aria-live="polite"></div>
        ${canSave ? `<label class="ct-sv"><input type="checkbox" name="s" checked><span><b>Save it ${c.customer_id ? 'in the customer’s profile' : 'for this customer'}</b><small>${wa ? (c.customer_id ? 'As the WhatsApp number — the mobile number stays as it is' : 'Used for the next messages too') : 'Used for the next e-mails too'}</small></span></label>` : ''}
        <div class="ct-f"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn btn-primary" data-ok>${icon(wa ? 'whatsapp' : 'mail')}Continue</button></div></form>`);
      document.body.appendChild(dlg);
      const i = dlg.querySelector('[name=v]'), st = dlg.querySelector('.ct-st'), ok = dlg.querySelector('[data-ok]');
      const val = () => (wa ? Contact.phone(i.value) : Contact.mail(i.value));
      const live = () => { const x = val(); ok.disabled = !x.ok; i.classList.toggle('ct-wrong', !!i.value.trim() && !x.ok);
        st.innerHTML = PCRAed.mark(!i.value.trim() ? '' : x.ok ? `<span class="t-ok">${icon('check')}${wa ? U.esc(Contact.show(x.num)) + (x.land ? ' · a landline, it may not have WhatsApp' : '') : U.esc(x.value)}</span>` : `<span class="t-no">${icon('alert')}${U.esc(wa ? x.why : 'Not a valid address')}${wa && x.fix ? ` — <button type="button" data-fix="${x.fix}">use ${U.esc(Contact.show(x.fix))}</button>` : ''}</span>`); };
      i.oninput = live; st.onclick = e => { const b = e.target.closest('[data-fix]'); if (b) { i.value = Contact.show(b.dataset.fix); live(); } };
      dlg.querySelectorAll('[data-x]').forEach(b => { b.onclick = () => dlg.close(); });
      dlg.querySelector('form').onsubmit = e => { e.preventDefault(); const x = val(); if (!x.ok) return; out = wa ? x.num : x.value; const sv = dlg.querySelector('[name=s]');
        if (sv && sv.checked) Contact.save(Object.assign({}, o, { customerId: (c && c.customer_id) || o.customerId }), wa ? { whatsapp: out } : { email: out }).catch(err => Toast.warn('Used, but not saved', err.message));
        dlg.close(); };
      dlg.addEventListener('keydown', e => e.stopPropagation());
      dlg.onclose = () => { dlg.remove(); res(out); };
      dlg.showModal(); live(); i.focus(); i.select();
    });
  },
  /** live check under the "To" field of a message dialog: marks a wrong number, offers the right one, saves it to the customer */
  attach(input, o) {
    const box = document.createElement('div'); box.className = 'ct-line'; (input.closest('label') || input).insertAdjacentElement('afterend', box);
    let c = null, orig = '';
    const kind = () => (o.kind ? o.kind() : 'whatsapp');
    const paint = () => {
      const wa = kind() === 'whatsapp', v = input.value.trim(); if (!v) { input.classList.remove('ct-wrong'); box.innerHTML = PCRAed.mark(wa && !o.passive ? `<span class="t-no">${icon('alert')}No WhatsApp number — type it with the country code</span>` : ''); return; }
      const x = wa ? Contact.phone(v) : Contact.mail(v); input.classList.toggle('ct-wrong', !x.ok);
      const known = !c ? true : wa ? [c.whatsapp, c.fix_whatsapp].some(n => n && Contact.digits(n) === x.num) : [c.email, c.fix_email].some(n => n && n.toLowerCase() === String(x.value).toLowerCase());
      const sv = x.ok && c && c.can_save && !known && (c.customer_id || o.name) ? `<button type="button" class="btn btn-xs" data-ctsave>${icon('check')}Save to the customer</button>` : '';
      box.innerHTML = PCRAed.mark(x.ok ? (wa ? `<span class="t-ok">${icon('check')}${U.esc(Contact.show(x.num))}${x.land ? ' · a landline, it may not have WhatsApp' : ''}</span>` : '') + sv
        : `<span class="t-no">${icon('alert')}${wa ? `<b class="mono">${Contact.html(v, x)}</b> ${U.esc(x.why)}` : 'Not a valid e-mail address'}</span>${wa && x.fix ? `<button type="button" class="btn btn-xs btn-primary" data-ctfix="${x.fix}">Use ${U.esc(Contact.show(x.fix))}</button>` : ''}`);
    };
    box.addEventListener('click', async e => {
      const f = e.target.closest('[data-ctfix]'), s = e.target.closest('[data-ctsave]'); e.preventDefault();
      if (f) { input.value = f.dataset.ctfix; input.dispatchEvent(new Event('input', { bubbles: true })); paint(); }
      if (s) { s.disabled = true; const wa = kind() === 'whatsapp', x = wa ? Contact.phone(input.value) : Contact.mail(input.value);
        try { await Contact.save({ customerId: (c && c.customer_id) || o.customerId, name: o.name, number: o.number, email: o.email, where: o.where }, wa ? { whatsapp: x.num } : { email: x.value }); if (c) c[wa ? 'whatsapp' : 'email'] = wa ? x.num : x.value; if (o.saved) o.saved(wa ? 'whatsapp' : 'email', wa ? x.num : x.value); paint(); }
        catch (err) { s.disabled = false; Toast.err('Not saved', err.message); } }
    });
    input.addEventListener('input', paint);
    paint();
    // what was corrected before is filled in when the number of the record is wrong
    if (!o.passive) Contact.get(o).then(r => { c = r; if (!c || !input.isConnected) return; const wa = kind() === 'whatsapp'; orig = input.value;
      if (wa && !o.passive && !Contact.phone(orig).ok) { const g = [c.fix_whatsapp, c.whatsapp, c.mobile].find(n => n && Contact.phone(n).ok); if (g) { input.value = Contact.phone(g).num; input.dispatchEvent(new Event('input', { bubbles: true })); } }
      if (o.loaded) o.loaded(c); paint(); });
    return { paint, get contact() { return c; } };
  },
  open(num, text) { return global.open(`https://wa.me/${Contact.digits(num)}${text ? '?text=' + encodeURIComponent(text) : ''}`, '_blank', 'noopener'); }
};

/* =====================================================================
   LinkBatch (v95) — the payment-link provider's batch file (eInvoice batch upload): the same columns, expiry format,
   mobile format, CSV and file name wherever a batch file is made (Deposit Waiver, Tools Box → Create Link).
   ===================================================================== */
const LinkBatch = {
  COLUMNS: ['OrderID', 'OrderName', 'OrderInfo', 'Amount', 'Currency', 'EffectiveStartDate', 'ExpiryDate', 'CardHolderName', 'CardHolderEmail', 'CardHolderMobile', 'Language', 'InvoiceType', 'Message'],
  /** "MM-DD-YYYY HH:MM:SS", days from today (or from base) */
  expiry(days, time, base) {
    const p = n => String(n).padStart(2, '0'), t = String(time || '15:00:00').trim();
    const d = base ? new Date(base) : new Date(); d.setDate(d.getDate() + (Number(days) || 5));
    const tt = /^\d{1,2}:\d{2}(:\d{2})?$/.test(t) ? (t.length <= 5 ? t + ':00' : t).padStart(8, '0') : '15:00:00';
    return `${p(d.getMonth() + 1)}-${p(d.getDate())}-${d.getFullYear()} ${tt}`;
  },
  /** UAE mobile without 971 (501695692, as in the provider sample); other numbers as they are */
  mobile(m) { const d = String(m || '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('971') ? d.slice(3) : d; },
  csv(rows, cols) {
    cols = cols || LinkBatch.COLUMNS;
    const esc = v => { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\r\n') + '\r\n';
  },
  fileName(d) { d = d || new Date(); const p = n => String(n).padStart(2, '0'); return `eInvoice_Batch_Upload-${p(d.getMonth() + 1)}-${p(d.getDate())}-${d.getFullYear()}.csv`; }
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
    this.pageSize = +(localStorage.getItem(this.o.psKey || 'dw_ps') || this.o.pageSize);   // psKey: a table can keep its own rows-per-page
    this.sort = this.o.sort || null;
    this.sel = new Set(); this.opened = new Set();   // (v136) o.expand = r => html: a row opens downwards with the arrow at its end
    // (v129) o.remote = async ({ limit, offset, q, sort, first }) => ({ rows, total }): the list stays on the server, only the rows of
    // this page are loaded. Search, order and pages ask again. Selected rows of other pages are kept (picked).
    if (this.o.remote) { this.total = 0; this.picked = new Map(); this.q = this.o.q || ''; this.page = this.o.page || 1; if (this.o.sizes && !this.o.sizes.includes(this.pageSize)) this.pageSize = this.o.pageSize; else if (this.pageSize > 250) this.pageSize = 100; }
    // (v79) the sort column each user chose for this table is remembered (prefKey: false = not remembered)
    this.prefKey = this.o.prefKey === false ? null : 'sort:' + (this.o.prefKey || (location.pathname.replace(/index\.html$/, '') + '|' + (this.o.exportName || this.o.title || '')));
    if (this.prefKey) {
      const useSaved = () => { const sv = Prefs.get(this.prefKey); if (sv && sv.key && this.cols.some(c => c.key === sv.key && c.sortable !== false) && !this._userSorted) { this.sort = { key: sv.key, dir: sv.dir === 'desc' ? 'desc' : 'asc' }; return true; } return false; };
      if (Prefs.map) useSaved(); else Prefs.load().then(() => { if (useSaved() && (this.rows.length || this._asked)) this.apply(); });
    }
    this.build();
  }
  build() {
    const canExp = this.o.canExport != null ? this.o.canExport : (DataTable.canExport ? DataTable.canExport(this) : true);
    const exp = !canExp ? '' : `<div class="dd" data-dd><button class="btn btn-sm">${icon('download')}Export<svg viewBox="0 0 24 24" style="transform:rotate(90deg);font-size:12px"><use href="#i-chevron"/></svg></button>
      <div class="dd-menu"><button data-exp="xlsx">${icon('xls')}Excel (.xlsx)</button><button data-exp="csv">${icon('doc')}CSV</button><button data-exp="pdf">${icon('pdf')}PDF report</button>
      ${this.o.selectable ? '<hr><button data-exp="xlsx-sel">' + icon('xls') + 'Selected rows → Excel</button>' : ''}${this.o.exportExtra || ''}</div></div>`;   /* v91: exportExtra = more menu items (handled by the page) */
    this.el.classList.add('card', 'dt');
    this.el.innerHTML = PCRAed.mark(`<div class="dt-bar">
        ${this.o.search ? `<div class="dt-search">${icon('search')}<input type="search" placeholder="Search in table…"></div>` : ''}
        <div class="dt-sel"><span class="dt-sel-n"></span>${this.o.bulk}<button class="icon-btn sm ghost" data-clear title="Clear selection">${icon('x')}</button></div>
        <span class="spacer"></span>${this.o.toolbar}${exp}</div>
      <div class="dt-scroll"><table class="tbl"><thead></thead><tbody></tbody><tfoot></tfoot></table></div>
      <div class="dt-foot"><span class="dt-count"></span><span class="spacer"></span>
        <label class="nowrap">Rows <select class="select input-sm dt-ps" style="width:76px;display:inline-block;margin-left:6px">${(this.o.sizes || [10, 25, 50, 100, 250]).map(n => `<option ${n === this.pageSize ? 'selected' : ''}>${n}</option>`).join('')}${this.o.remote ? '' : `<option value="100000" ${this.pageSize > 1000 ? 'selected' : ''}>All</option>`}</select></label>
        <div class="pager"></div></div>`);
    const s = this.el.querySelector('.dt-search input');
    if (s) s.addEventListener('input', U.debounce(() => { this.q = s.value.trim().toLowerCase(); this.page = 1; this.apply(); }, this.o.remote ? 320 : 160)); if (s && this.q) s.value = this.q;
    this.el.querySelector('.dt-ps').addEventListener('change', e => { this.pageSize = +e.target.value; try { localStorage.setItem(this.o.psKey || 'dw_ps', this.pageSize); } catch (x) { /* */ } this.page = 1; this.o.remote ? this.fetch() : this.render(); });
    this.el.addEventListener('click', e => this.onClick(e));
    this.el.addEventListener('change', e => {
      if (e.target.matches('.row-cb')) { const k = e.target.dataset.k; e.target.checked ? this.sel.add(k) : this.sel.delete(k); if (this.picked) { e.target.checked ? this.picked.set(k, this.rows.find(x => String(this.o.rowKey(x)) === k)) : this.picked.delete(k); } e.target.closest('tr').classList.toggle('selected', e.target.checked); this.updSel(); }
      if (e.target.matches('.all-cb')) { const pageRows = this.pageRows(); pageRows.forEach(r => { const k = String(this.o.rowKey(r)); e.target.checked ? this.sel.add(k) : this.sel.delete(k); if (this.picked) e.target.checked ? this.picked.set(k, r) : this.picked.delete(k); }); this.render(); }
    });
  }
  setRows(rows) { this._hay = new WeakMap(); this.rows = rows || []; const keys = new Set(this.rows.map(r => String(this.o.rowKey(r)))); for (const k of [...this.sel]) if (!keys.has(k)) this.sel.delete(k); this.apply(); }
  // (v129) one page from the server
  async fetch() {
    const id = this._asked = (this._asked || 0) + 1;
    this.el.classList.add('dt-wait');
    if (!this.rows.length) this.el.querySelector('tbody').innerHTML = PCRAed.mark(Array.from({ length: Math.min(this.pageSize, 12) }, () => `<tr class="dt-sk"><td colspan="${this.cols.length + (this.o.selectable ? 1 : 0)}"><span class="skeleton"></span></td></tr>`).join(''));
    try {
      let res = await this.o.remote({ limit: this.pageSize, offset: (this.page - 1) * this.pageSize, q: this.q, sort: this.sort });
      if (id !== this._asked) return;
      const last = Math.max(1, Math.ceil(res.total / this.pageSize));
      if (this.page > last) { this.page = last; return this.fetch(); }     // fewer rows than before: the last page
      this.rows = this.view = res.rows; this.total = res.total;
      this.rows.forEach(r => { const k = String(this.o.rowKey(r)); if (this.sel.has(k)) this.picked.set(k, r); });
      this.el.classList.remove('dt-wait'); this.render();
    } catch (e) {
      if (id !== this._asked) return;
      this.el.classList.remove('dt-wait'); this.rows = this.view = [];
      this.el.querySelector('tbody').innerHTML = PCRAed.mark(`<tr><td colspan="${this.cols.length + (this.o.selectable ? 1 : 0)}"><div class="dt-empty">${icon('alert')}<b>Could not load</b>${U.esc(this.o.errorText ? this.o.errorText(e) : e.message)}<br><button class="btn btn-sm" data-retry style="margin-top:12px">Try again</button></div></td></tr>`);
    }
  }
  // every row of the list, asked for in parts (export, "select all")
  async fetchAll(max = Infinity, onPart) {
    const out = [], n = Math.min(this.total, max);
    while (out.length < n) { const part = await this.o.remote({ limit: Math.min(2000, n - out.length), offset: out.length, q: this.q, sort: this.sort, part: true }); if (!part.rows.length) break; out.push(...part.rows); if (onPart) onPart(out.length, n); }
    return out;
  }
  apply() {
    if (this.o.remote) return this.fetch();
    let v = this.rows;
    if (this.q) {
      const terms = this.q.split(/\s+/).filter(Boolean);
      // the text of a row is built once and kept until the rows change (typing stays fast on 10,000+ rows)
      const H = this._hay || (this._hay = new WeakMap());
      v = v.filter(r => {
        let hay = H.get(r);
        if (hay === undefined) { hay = (r.search || '') + ' ' + this.cols.map(c => { try { return c.get ? c.get(r) : r[c.key]; } catch (e) { return ''; } }).join(' ').toLowerCase(); H.set(r, hay); }
        return terms.every(t => hay.includes(t));
      });
    }
    if (this.sort) {
      const c = this.cols.find(x => x.key === this.sort.key);
      if (c) {
        const get = c.sortGet || c.get || (r => r[c.key]);
        const dir = this.sort.dir === 'desc' ? -1 : 1;
        // each value read once, compared with one shared collator (localeCompare per pair was slow on big lists)
        const keyed = v.map(r => { let k; try { k = get(r); } catch (e) { k = null; } return [r, k]; });
        keyed.sort((a, b) => {
          const x = a[1], y = b[1];
          if (x == null || x === '') return (y == null || y === '') ? 0 : 1; if (y == null || y === '') return -1;
          if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
          return COLLATOR.compare(String(x), String(y)) * dir;
        });
        v = keyed.map(e => e[0]);
      }
    }
    this.view = v;
    const maxPage = Math.max(1, Math.ceil(v.length / this.pageSize));
    if (this.page > maxPage) this.page = maxPage;
    this.render();
  }
  count() { return this.o.remote ? this.total : this.view.length; }
  pageRows() { if (this.o.remote) return this.rows; const s = (this.page - 1) * this.pageSize; return this.view.slice(s, s + this.pageSize); }
  render() {
    const thead = this.el.querySelector('thead'), tbody = this.el.querySelector('tbody'), tfoot = this.el.querySelector('tfoot');
    const pr = this.pageRows();
    const allSel = pr.length && pr.every(r => this.sel.has(String(this.o.rowKey(r))));
    thead.innerHTML = PCRAed.mark(`<tr>${this.o.selectable ? `<th class="cb"><label class="check"><input type="checkbox" class="all-cb" ${allSel ? 'checked' : ''}><span></span></label></th>` : ''}${this.cols.map(c => {
      const sorted = this.sort && this.sort.key === c.key;
      const sortable = c.sortable !== false;
      return `<th class="${c.align || ''} ${sortable ? 'sortable' : ''} ${sorted ? 'sorted' + (this.sort.dir === 'asc' ? ' up' : '') : ''}" ${sortable ? `data-sort="${c.key}"` : ''} style="${c.width ? `width:${c.width}` : ''}">${PCRAed.mark(c.label, { label: true })}${sortable ? `<span class="sort">${sorted ? (this.sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>` : ''}</th>`;
    }).join('')}${this.o.expand ? '<th class="dt-xh"></th>' : ''}</tr>`);
    if (!this.view.length) {
      tbody.innerHTML = PCRAed.mark(`<tr><td colspan="${this.cols.length + (this.o.selectable ? 1 : 0) + (this.o.expand ? 1 : 0)}"><div class="dt-empty">${icon('search')}<b>Nothing here</b>${U.esc(this.o.emptyText)}</div></td></tr>`);
    } else {
      tbody.innerHTML = PCRAed.mark(pr.map(r => {
        const k = String(this.o.rowKey(r));
        const sel = this.sel.has(k), op = !!this.o.expand && this.opened.has(k);
        return `<tr class="${this.o.onRowClick ? 'click' : ''} ${sel ? 'selected' : ''} ${op ? 'dt-open' : ''}" data-k="${U.esc(k)}">${this.o.selectable ? `<td class="cb"><label class="check" onclick="event.stopPropagation()"><input type="checkbox" class="row-cb" data-k="${U.esc(k)}" ${sel ? 'checked' : ''}><span></span></label></td>` : ''}${this.cols.map(c => `<td class="${c.align || ''} ${c.cls || ''}">${c.html ? c.html(r) : U.esc(c.get ? c.get(r) : r[c.key])}</td>`).join('')}${this.o.expand ? `<td class="dt-xt"><button type="button" class="dt-xb" data-xrow="${U.esc(k)}" aria-expanded="${op}" aria-label="${op ? 'Hide' : 'Show'} the details" title="${op ? 'Hide' : 'Show'} the details"><svg viewBox="0 0 24 24"><use href="#i-chevron"/></svg></button></td>` : ''}</tr>${op ? `<tr class="dt-x" data-xof="${U.esc(k)}"><td colspan="${this.cols.length + (this.o.selectable ? 1 : 0) + 1}"><div>${this.o.expand(r)}</div></td></tr>` : ''}`;
      }).join(''));
    }
    const sums = this.cols.filter(c => c.sum);
    if (this.o.totals && sums.length && this.view.length) {
      tfoot.innerHTML = PCRAed.mark(`<tr>${this.o.selectable ? '<td></td>' : ''}${this.cols.map((c, i) => {
        if (c.sum) { const t = U.sum(this.view, c.get || (r => r[c.key])); return `<td class="right"><span class="amt">${U.money(t)}</span></td>`; }
        return i === 0 ? `<td>Total · ${U.int(this.view.length)}</td>` : '<td></td>';
      }).join('')}</tr>`);
    } else tfoot.innerHTML = '';
    // footer
    const N = this.count(), from = N ? (this.page - 1) * this.pageSize + 1 : 0, to = Math.min(N, this.page * this.pageSize);
    this.el.querySelector('.dt-count').textContent = `Showing ${U.int(from)}–${U.int(to)} of ${U.int(N)}${this.view.length !== this.rows.length ? ` (filtered from ${U.int(this.rows.length)})` : ''}`;
    const pages = Math.max(1, Math.ceil(N / this.pageSize));
    const p = this.page, btns = [];
    const push = (n, l) => btns.push(`<button data-page="${n}" class="${n === p ? 'on' : ''}" ${n < 1 || n > pages ? 'disabled' : ''}>${l || n}</button>`);
    push(p - 1, '‹');
    const set = new Set([1, pages, p - 1, p, p + 1].filter(n => n >= 1 && n <= pages));
    let last = 0; [...set].sort((a, b) => a - b).forEach(n => { if (n - last > 1) btns.push('<button disabled>…</button>'); push(n); last = n; });
    push(p + 1, '›');
    this.el.querySelector('.pager').innerHTML = PCRAed.mark(pages > 1 || (this.o.pager && N) ? btns.join('') : '');
    this.updSel();
    if (this.o.afterRender) this.o.afterRender(this);
  }
  updSel() {
    const box = this.el.querySelector('.dt-sel');
    box.classList.toggle('on', this.sel.size > 0);
    this.el.querySelector('.dt-sel-n').textContent = `${U.int(this.sel.size)} selected`;
    if (this.o.remote && this.o.selectable) {   // the whole list, not only this page
      let b = this.el.querySelector('[data-pickall]');
      if (!b) { b = document.createElement('button'); b.className = 'btn btn-xs'; b.dataset.pickall = ''; this.el.querySelector('.dt-sel-n').after(b); }
      const max = this.o.pickMax || 5000, all = this.rows.length && this.rows.every(r => this.sel.has(String(this.o.rowKey(r))));
      b.hidden = !(all && this.total > this.rows.length && this.sel.size < Math.min(this.total, max));
      b.textContent = this.total > max ? `Select the first ${U.int(max)}` : `Select all ${U.int(this.total)}`;
    }
    if (this.o.onSel) this.o.onSel(this.sel.size);
  }
  selectedRows() { if (this.picked) return [...this.sel].map(k => this.picked.get(k)).filter(Boolean); return this.rows.filter(r => this.sel.has(String(this.o.rowKey(r)))); }
  clearSel() { this.sel.clear(); if (this.picked) this.picked.clear(); this.render(); }
  onClick(e) {
    const dd = e.target.closest('[data-dd]');
    $$('.dd.open').forEach(d => { if (d !== dd) d.classList.remove('open'); });
    if (dd && e.target.closest('[data-dd] > .btn')) { dd.classList.toggle('open'); e.stopPropagation(); return; }
    const exp = e.target.closest('[data-exp]');
    if (exp) { dd && dd.classList.remove('open'); this.export(exp.dataset.exp); return; }
    const th = e.target.closest('th[data-sort]');
    if (th) { const k = th.dataset.sort; this.sort = this.sort && this.sort.key === k ? { key: k, dir: this.sort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: (this.cols.find(c => c.key === k) || {}).numeric ? 'desc' : 'asc' }; this._userSorted = true; if (this.prefKey) Prefs.set(this.prefKey, this.sort); if (this.o.onSort) this.o.onSort(this.sort); this.apply(); return; }
    const xr = e.target.closest('[data-xrow]');
    if (xr) { const k = xr.dataset.xrow, on = !this.opened.has(k); if (on) this.opened.add(k); else this.opened.delete(k); this.render(); const b = [...this.el.querySelectorAll('[data-xrow]')].find(x => x.dataset.xrow === k); if (b) b.focus({ preventScroll: true }); if (on) { const d = [...this.el.querySelectorAll('.dt-x')].find(x => x.dataset.xof === k); if (d) { d.classList.add('in'); d.scrollIntoView({ block: 'nearest' }); } } return; }
    const pg = e.target.closest('[data-page]');
    if (e.target.closest('[data-retry]')) { this.fetch(); return; }
    const pa = e.target.closest('[data-pickall]');
    if (pa) { pa.disabled = true; pa.textContent = 'Loading…'; this.fetchAll(this.o.pickMax || 5000).then(l => { l.forEach(r => { const k = String(this.o.rowKey(r)); this.sel.add(k); this.picked.set(k, r); }); this.render(); }).catch(x => Toast.err(x.message)).finally(() => { pa.disabled = false; this.updSel(); }); return; }
    if (pg && !pg.disabled) { this.page = +pg.dataset.page; this.o.remote ? this.fetch() : this.render(); this.el.querySelector('.dt-scroll').scrollTop = 0; return; }
    if (e.target.closest('[data-clear]')) { this.clearSel(); return; }
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    const tr = e.target.closest('tbody tr[data-k]');
    if (tr && this.o.onRowClick) { const r = this.view.find(x => String(this.o.rowKey(x)) === tr.dataset.k); if (r) this.o.onRowClick(r); }
  }
  exportCols() { return this.allCols.filter(c => c.export !== false && (c.exp || c.get || c.key)); }
  async export(kind) {
    let rows = kind === 'xlsx-sel' ? this.selectedRows() : this.view;
    if (this.o.remote && kind !== 'xlsx-sel' && this.total > this.rows.length) {
      if (kind === 'pdf' && this.total > 5000) { Toast.warn('Too many rows for a PDF', `${U.int(this.total)} rows — choose a stage or dates (at most 5,000), or use Excel.`); return; }
      const c = this.el.querySelector('.dt-count'), was = c.textContent;
      try { rows = await this.fetchAll(Infinity, (n, N) => { c.textContent = `Preparing the export… ${U.int(n)} of ${U.int(N)}`; }); } catch (e) { return Toast.err('The export stopped', e.message); } finally { c.textContent = was; }
    }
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
  meta() { return { company: Brand.company, user: '', brand: '' }; },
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
  /** Branded A4 header: company logo (left, centred on the text block), title, company,
   *  an optional extra line (address / contact) and who/when. Returns the y where content starts.
   *  v25: only the company logo is printed (no PRS logo); the PRS name stays in the footer. */
  pdfHeader(doc, title, sub, extra) {
    const W = doc.internal.pageSize.getWidth();
    const m = Exporter.meta();
    const lines = [
      `${m.company || Brand.company}${m.brand ? '  |  ' + m.brand : ''}`,
      extra || '',
      `Generated ${U.fmtDT(new Date())}${m.user ? ' by ' + m.user : ''}${sub ? '  |  ' + sub : ''}`
    ].filter(Boolean);
    const top = 20, titleBase = top + 12, step = 11.5;
    const bottom = titleBase + 4 + lines.length * step;       // lowest text descender
    let x = 30;
    if (Brand.logoData) {
      try {
        const w = 78, h = w * Brand.ratio;                      // the artwork only, real proportions
        doc.addImage(Brand.logoData, Brand.logoType, 30, top + (bottom - top - h) / 2 - 1, w, h, 'pcr_logo', 'SLOW');
        x = 30 + w + 14;
      } catch (e) { /* logo is optional */ }
    }
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text(Exporter.ascii(title), x, titleBase);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(100, 116, 139);
    lines.forEach((t, i) => doc.text(Exporter.ascii(t), x, titleBase + 4 + (i + 1) * step - 2, { maxWidth: W - 30 - x }));
    const ruleY = bottom + 8;
    doc.setDrawColor(204, 20, 20); doc.setLineWidth(1.4); doc.line(30, ruleY, W - 30, ruleY);
    doc.setDrawColor(228, 232, 240); doc.setLineWidth(.5); doc.line(30, ruleY + 2.5, W - 30, ruleY + 2.5);
    doc.setTextColor(15, 23, 42);
    return ruleY + 20;
  },
  pdfFooter(doc) {
    const n = doc.internal.getNumberOfPages(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(130, 140, 155);
      doc.setDrawColor(228, 232, 240); doc.setLineWidth(.5); doc.line(30, H - 28, W - 30, H - 28);
      doc.text(Exporter.ascii(`${Exporter.meta().company || Brand.company}  |  PRS - Premium Rental Solution`), 32, H - 16);
      doc.text(`Page ${i} of ${n}`, W - 32, H - 16, { align: 'right' });
    }
  },
  /** jsPDF core fonts are WinAnsi only — map common unicode to safe characters */
  ascii(s) { return String(s == null ? '' : s).replace(/[–—]/g, '-').replace(/[·•]/g, '|').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/→/g, '->').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, ''); },
  /** v116: opts.blob = give the PDF back (print window) instead of downloading it */
  pdfTable(title, cols, rows, name, sub, opts) {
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
    if (opts && opts.blob) return doc.output('blob');
    doc.save(name + '.pdf');
    Toast.ok('PDF downloaded', name + '.pdf');
  }
};

/* =====================================================================
   Brand — PRS · Premium Rental Solution (Premium Car Rentals)
   ===================================================================== */
const Brand = {
  name: 'PRS',
  full: 'Premium Rental Solution',
  company: 'Premium Car Rentals',
  // The ORIGINAL logo files, used as they are (assets/brand/). Never edited or resized on disk.
  //   prs_logo.png  1774 × 887  transparent — PRS · Premium Rental Solution (the software)
  //   pcr_logo.png  1024 × 1024 transparent — Premium Car Rentals (the company); the artwork sits
  //                 in the area x 81–921, y 332–687 (841 × 356), the rest is transparent space,
  //                 so it is shown through a window on that area (see .pcr-crop in core.css).
  prs: ROOT + 'assets/brand/prs/prs_logo.png?v=' + ASSET_V,
  pcr: ROOT + 'assets/brand/pcr/pcr_logo.png?v=' + ASSET_V,
  get prsMark() { return this.prs; },
  get logo() { return this.pcr; },
  PRS_SIZE: { w: 1774, h: 887 },
  PCR_SIZE: { w: 1024, h: 1024 },
  PCR_ART: { x: 81, y: 332, w: 841, h: 356 },
  prsRatio: 887 / 1774,            // height / width of the PRS logo
  ratio: 356 / 841,                // height / width of the PCR artwork
  logoData: null, prsData: null, logoType: 'PNG',
  _p: null,
  /** PDFs: the original logos drawn at print size (transparent PNG) so each PDF stays small */
  loadLogo() {
    if (this._p) return this._p;
    const draw = (src, sx, sy, sw, sh, w) => new Promise(res => {
      const img = new Image();
      img.onload = () => {
        try {
          const h = Math.round(w * sh / sw), c = document.createElement('canvas'); c.width = w; c.height = h;
          const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
          res(c.toDataURL('image/png'));
        } catch (e) { res(null); }
      };
      img.onerror = () => res(null); img.src = src;
    });
    const A = this.PCR_ART;
    this._p = draw(this.pcr, A.x, A.y, A.w, A.h, 480).then(a => { Brand.logoData = a; return a; });
    return this._p;
  },
  /** Company logo (original file) on a white tile, showing its artwork area */
  pcrImg(cls) { return `<span class="pcr-crop ${cls || ''}"><img src="${this.pcr}" alt="Premium Car Rentals" draggable="false"></span>`; },
  tile(cls) { return `<span class="logo-tile ${cls || ''}">${this.pcrImg()}</span>`; },
  /** PRS logo (original file, whole image) on a white pill */
  prsTile(cls) { return `<span class="prs-tile ${cls || ''}"><img src="${this.prs}" alt="PRS · Premium Rental Solution" draggable="false"></span>`; }
};

/* =====================================================================
   Permissions — one list for every module.
   Area → actions. Must match migrations/SQL_010.sql → dw.perm_catalog().
   ===================================================================== */
const PERM_ACTIONS = { view: 'View', add: 'Add', edit: 'Edit', delete: 'Delete', import: 'Import', export: 'Export' };
const PERM_MODULES = [
  { id: 'dw', name: 'Deposit Waiver', icon: 'shield', color: '#6366f1', areas: [
    ['dw.dashboard', 'Dashboard', 'Overview figures and today’s tasks', ['view']],
    ['dw.profit', 'Profitability', 'Is the waiver programme paying off', ['view']],
    ['dw.collections', 'Collections', 'Outstanding customers: reminders, remarks, promises, payment links', ['view', 'edit', 'export']],
    ['dw.claims', 'Cardoo Claims', 'Claim window, ready to claim, submitted claims', ['view', 'edit', 'export']],
    ['dw.cardoo', 'Cardoo Account', 'PO invoices, settlements and balance statement', ['view', 'edit', 'delete', 'import', 'export']],
    ['dw.matching', 'Cardoo Matching', 'Caryaati ↔ Cardoo differences', ['view', 'export']],
    ['dw.checks', 'Reconciliation', 'Cross-report checks that need attention', ['view', 'export']],
    ['dw.records', 'Records', 'Waiver contracts, Cardoo bookings, rent payments', ['view', 'export']],
    ['dw.import', 'Import & Sync', 'Upload Caryaati / Cardoo reports and sync them', ['view', 'import']],
    ['dw.activity', 'Activity Log', 'Messages, updates, syncs and sign-ins', ['view']],
    ['dw.settings', 'Settings', 'Company details, rules, tags and message templates', ['view', 'edit']]] },
  { id: 'cc', name: 'Collection Center', icon: 'cash', color: '#10b981', areas: [
    ['cc.cash_vault', 'Cash Vault', 'Daily denomination counts', ['view', 'add', 'edit', 'delete']],
    ['cc.staff', 'Staff Balance', 'Cash given to / returned by staff', ['view', 'add', 'edit', 'delete']],
    ['cc.expenses', 'Expenses', 'Expenses register (import = RTA receipts)', ['view', 'add', 'edit', 'delete', 'import', 'export']],
    ['cc.received', 'Received', 'Received register (import = daily collection reports)', ['view', 'add', 'edit', 'delete', 'import', 'export']],
    ['cc.refunds', 'Card refunds', 'Refund records and customer messages', ['view', 'add', 'edit', 'delete']],
    ['cc.reports', 'Reports', 'Reports, cash book, day-by-day (export = PDF / Excel)', ['view', 'export']],
    ['cc.differences', 'Cash differences', 'Investigate and resolve cash count differences', ['view', 'edit']],
    ['cc.backup', 'Backup', 'Full Excel workbook (export) and restore (import)', ['export', 'import']],
    ['cc.settings', 'Settings', 'Payment types, company & messages, link payouts', ['view', 'edit']]] },
  { id: 'vc', name: 'Vehicles Center', icon: 'car', color: '#0ea5e9', areas: [
    ['vc.dashboard', 'Dashboard', 'Fleet overview and alerts', ['view']],
    ['vc.fleet', 'Vehicles', 'Vehicle list, details, status and notes', ['view', 'add', 'edit', 'delete', 'export']],
    ['vc.registrations', 'Registrations', 'Registration dates, passing, remarks and registration cards', ['view', 'edit', 'delete', 'import']],
    ['vc.salik', 'Salik tags', 'Tags and accounts (import = Salik list)', ['view', 'edit', 'import']],
    ['vc.deals', 'Purchase & sale', 'Purchase invoices, dealers and money received for sold vehicles (an entry in Expenses / Received also needs that access)', ['view', 'add', 'edit', 'delete']],
    ['vc.rates', 'Rental rates', 'Daily / weekly / monthly rates, deposits, km limits', ['view', 'edit']],
    ['vc.workorders', 'Work orders', 'Maintenance work orders (export = print)', ['view', 'add', 'edit', 'delete', 'export']],
    ['vc.maintenance', 'Maintenance', 'Service status, mileage and schedule (import = Caryaati files, delete = correct a mileage / open a finished order again)', ['view', 'edit', 'import', 'delete', 'export']],
    ['vc.maint_contact', 'Maintenance: customer contact', 'Customer mobile and e-mail in Maintenance (edit = send WhatsApp / e-mail)', ['view', 'edit']],
    ['vc.import', 'Import & update', 'RTA vehicles file and quick-update CSV', ['import']],
    ['vc.reports', 'Reports', 'Fleet and maintenance reports', ['view', 'export']],
    ['vc.activity', 'Activity', 'History of every change', ['view']],
    ['vc.settings', 'Settings', 'Alerts, VAT, work order header and terms', ['view', 'edit']]] },
  { id: 'cu', name: 'Customers Base', icon: 'people', color: '#f97316', areas: [
    ['cu.customers', 'Customers & drivers', 'Customer profiles, documents, additional drivers (import = Excel customer list, delete = archive)', ['view', 'add', 'edit', 'delete', 'import', 'export']],
    ['cu.companies', 'Companies', 'Company profiles and which customers belong to them', ['view', 'add', 'edit', 'delete']],
    ['cu.activity', 'Activity', 'History of every customer and company change', ['view']]] },
  { id: 'tr', name: 'Traffic Fines & Salik', icon: 'alert', color: '#ef4444', areas: [
    ['tr.fines', 'Traffic Fines', 'Dubai Police fines: import, match to the rental, invoice and e-mail the customer', ['view', 'edit', 'import', 'export']],
    ['tr.salik', 'Salik Trips', 'Salik toll trips: import, match to the rental, invoice and e-mail the customer', ['view', 'edit', 'import', 'export']],
    ['tr.settings', 'Settings', 'E-mail sender, Cc and signature for fine and Salik e-mails', ['view', 'edit']]] },
  { id: 'ra', name: 'Reservations & Rentals', icon: 'key', color: '#0ea5e9', areas: [
    ['ra.reservations', 'Reservations', 'Bookings before finalisation (delete = cancel a reservation)', ['view', 'add', 'edit', 'delete']],
    ['ra.agreements', 'Rental agreements', 'Finalise (add), correct, extend / renew, close (edit), cancel (delete), print', ['view', 'add', 'edit', 'delete', 'export']],
    ['ra.payments', 'Payments', 'Post payments (add) and reverse them (edit)', ['view', 'add', 'edit']],
    ['ra.pay_in', 'Customer payments: delete', 'Delete what customers sent through the payment page (receipts, card details, requests)', ['delete']],
    ['ra.fine_direct', 'Fines paid by the customer', 'Fines the customer paid straight to the department: mark (add), change the details (edit), revert (delete), see details and proof (view)', ['view', 'add', 'edit', 'delete']],
    ['ra.rates', 'Agreed rate', 'Agree a rate other than the vehicle rate, change it on renewal / correction', ['edit']],
    ['ra.settings', 'Settings', 'Renewal reminders, e-mail sender, Cc and signature', ['view', 'edit']]] },
  { id: 'web', name: 'Website', icon: 'globe', color: '#d3121b', areas: [
    ['web.vehicles', 'Listings', 'Cars on the website: names, texts, features', ['view', 'edit']],
    ['web.photos', 'Photos', 'Upload, order and remove photos', ['view', 'edit']],
    ['web.pricing', 'Prices', 'Prices, seasons, VAT and fees', ['view', 'edit']],
    ['web.availability', 'Availability', 'Hours, closed periods, online reservations on / off', ['view', 'edit']],
    ['web.content', 'Pages & homepage', 'Texts, menus, homepage sections', ['view', 'edit']],
    ['web.seo', 'Search engines', 'Titles, descriptions, addresses for Google', ['view', 'edit']],
    ['web.reviews', 'Google Reviews', 'Rating, chosen reviews and the connection with Google', ['view', 'edit']],
    ['web.publish', 'Publish', 'Put cars, pages and the homepage on the website', ['edit']],
    ['web.promos', 'Offers', 'Discounts and codes', ['view', 'edit']],
    ['web.accounts', 'Website customers', 'Accounts, requests and messages', ['view', 'edit']],
    ['web.docs', 'Website documents', 'See and check documents sent on the website', ['view', 'edit']],
    ['web.settings', 'Website settings', 'Brand, registration, document rules, notifications, change log', ['view', 'edit']],
    ['web.reports', 'Statistics', 'Visits and reservations', ['view']]] },
  { id: 'tb', name: 'Tools Box', icon: 'wrench', color: '#8b5cf6', areas: [      // v132: every section of the Tools Box on its own
    ['tb.nrm', 'NRM Contracts', 'NRM contracts and drivers (view = saved contracts, add = make and save contracts, edit = driver details and replacing a saved contract)', ['view', 'add', 'edit']],
    ['tb.returning', 'Returning Customers', 'Customers who are expected back after their rental (edit = add a customer, change the date or remove, export = Excel / PDF)', ['view', 'edit', 'export']],
    ['tb.replacement', 'Replacement Cars', 'Contracts that drive a replacement car until their own car is available (edit = messages, notes, mark as done, add a rental)', ['view', 'edit']],
    ['tb.quote', 'Quotation', 'Price offers (also needs Reservations, which decides who can add and edit them)', ['view']],
    ['tb.parking', 'Parking Messages', 'Parking and police messages to the renter (also needs Customers & drivers or Rental agreements)', ['view']],
    ['tb.parkpatch', 'Parking Patch', 'Parking trips as a Salik report for Caryaati (also needs Salik Trips: edit or export)', ['view']],
    ['tb.link', 'Create Link', 'Payment-link batch file for the provider', ['view']],
    ['tb.pdf', 'PDF Tools', 'JPG to PDF and PDF to JPG in the browser', ['view']]] }
];
const PERM_CATALOG = Object.fromEntries(PERM_MODULES.flatMap(m => m.areas.map(a => [a[0], a[3]])));

/** Permissions of a user before SQL_010 (or with no detailed permissions): same as the old settings */
function legacyPerms(u) {
  if (!u) return {};
  if (u.role === 'admin') return JSON.parse(JSON.stringify(PERM_CATALOG));
  const o = {}, mgr = u.role === 'manager', cc = u.cc || {};
  if (u.dw_access !== false) Object.assign(o, {
    'dw.dashboard': ['view'], 'dw.profit': ['view'], 'dw.collections': ['view', 'edit', 'export'], 'dw.claims': ['view', 'edit', 'export'],
    'dw.cardoo': mgr ? ['view', 'edit', 'delete', 'import', 'export'] : ['view', 'export'], 'dw.matching': ['view', 'export'], 'dw.checks': ['view', 'export'],
    'dw.records': ['view', 'export'], 'dw.import': mgr ? ['view', 'import'] : ['view'], 'dw.activity': ['view'], 'dw.settings': mgr ? ['view', 'edit'] : ['view'] });
  const lv = k => cc[k] === 'edit' ? ['view', 'add', 'edit', 'delete'] : cc[k] === 'view' ? ['view'] : null;
  if (lv('cash_vault')) { o['cc.cash_vault'] = lv('cash_vault'); o['cc.staff'] = lv('cash_vault'); o['cc.differences'] = cc.cash_vault === 'edit' ? ['view', 'edit'] : ['view']; }
  ['expenses', 'received'].forEach(k => { const a = lv(k); if (!a) return; if (cc.import && cc[k] === 'edit') a.push('import'); if (cc.export) a.push('export'); o['cc.' + k] = a; });
  if (lv('expenses') || lv('received')) o['cc.refunds'] = cc.expenses === 'edit' ? ['view', 'add', 'edit'] : cc.received === 'edit' ? ['view', 'edit'] : ['view'];
  if (lv('cash_vault') || lv('expenses') || lv('received')) { o['cc.reports'] = cc.export ? ['view', 'export'] : ['view']; o['cc.settings'] = ['view']; if (cc.export) o['cc.backup'] = ['export']; }
  const v = u.vc_access;
  if (v === 'view' || v === 'edit') {
    const e = v === 'edit';
    Object.assign(o, { 'vc.dashboard': ['view'], 'vc.fleet': e ? ['view', 'add', 'edit', 'export'] : ['view', 'export'], 'vc.registrations': e ? ['view', 'edit'] : ['view'],
      'vc.salik': e ? ['view', 'edit', 'import'] : ['view'], ...(e ? { 'vc.deals': ['view', 'add', 'edit'] } : {}), 'vc.rates': e ? ['view', 'edit'] : ['view'], 'vc.workorders': e ? ['view', 'add', 'edit', 'export'] : ['view', 'export'],
      'vc.reports': ['view', 'export'], 'vc.activity': ['view'], 'vc.settings': e ? ['view', 'edit'] : ['view'] });
    if (e) o['vc.import'] = ['import'];
    o['vc.maintenance'] = e ? ['view', 'edit', 'import', 'export'] : ['view']; if (e) o['vc.maint_contact'] = ['view', 'edit'];   // SQL_081
  }
  // Customers Base (SQL_012): anyone who can work in a module may look up / maintain customers
  // Traffic Fines & Salik (SQL_016): from the Received level
  if (cc.received === 'edit') Object.assign(o, { 'tr.fines': mgr ? ['view', 'edit', 'import', 'export'] : ['view', 'edit', 'export'], 'tr.salik': mgr ? ['view', 'edit', 'import', 'export'] : ['view', 'edit', 'export'], 'tr.settings': mgr ? ['view', 'edit'] : ['view'] });
  else if (cc.received === 'view') Object.assign(o, { 'tr.fines': ['view'], 'tr.salik': ['view'], 'tr.settings': ['view'] });
  // Reservations & Rental Agreements (SQL_017): from the Vehicles Center / Received level
  if (u.vc_access === 'edit' || cc.received === 'edit') Object.assign(o, { 'ra.reservations': mgr ? ['view', 'add', 'edit', 'delete'] : ['view', 'add', 'edit'], 'ra.agreements': mgr ? ['view', 'add', 'edit', 'delete', 'export'] : ['view', 'add', 'edit', 'export'], 'ra.payments': mgr ? ['view', 'add', 'edit'] : ['view', 'add'], 'ra.fine_direct': mgr ? ['view', 'add', 'edit', 'delete'] : ['view', 'add'], 'ra.settings': mgr ? ['view', 'edit'] : ['view'] }, mgr ? { 'ra.rates': ['edit'] } : {});
  else if (u.vc_access === 'view' || cc.received === 'view') Object.assign(o, { 'ra.reservations': ['view'], 'ra.agreements': ['view'], 'ra.payments': ['view'], 'ra.fine_direct': ['view'], 'ra.settings': ['view'] });
  if (Object.keys(o).length) Object.assign(o, { 'cu.customers': mgr ? ['view', 'add', 'edit', 'import', 'export'] : ['view', 'add', 'edit'], 'cu.companies': ['view', 'add', 'edit'], 'cu.activity': ['view'] });
  // Tools Box (SQL_095): the tools of before, NRM contracts, and the returning customers for whoever sees the rentals
  Object.assign(o, { 'tb.nrm': ['view', 'add', 'edit'], 'tb.quote': ['view'], 'tb.parking': ['view'], 'tb.parkpatch': ['view'], 'tb.link': ['view'], 'tb.pdf': ['view'] });
  if ((o['ra.agreements'] || []).includes('edit')) o['tb.returning'] = ['view', 'edit', 'export']; else if ((o['ra.agreements'] || []).includes('view')) o['tb.returning'] = ['view', 'export'];
  if (o['tb.returning']) o['tb.replacement'] = (o['ra.agreements'] || []).includes('edit') ? ['view', 'edit'] : ['view'];      // SQL_100
  return o;
}
const Perms = {
  catalog: PERM_CATALOG, modules: PERM_MODULES, actions: PERM_ACTIONS,
  current: null,                    // the signed-in user (set by Shell.mount / modules)
  isAdmin: u => !!u && (u.role === 'admin' || u.is_admin === true || u.role === 'owner'),
  of(u) { if (!u) return {}; if (Perms.isAdmin(u)) return PERM_CATALOG; return u.perms && typeof u.perms === 'object' ? u.perms : legacyPerms(u); },
  /** can(user, 'cc.expenses', 'delete'); area 'vc.*' = any area of that module */
  can(u, area, action = 'view') {
    if (!u) return false;
    if (Perms.isAdmin(u)) return true;
    const p = Perms.of(u);
    if (area.endsWith('*')) { const pre = area.slice(0, -1); return Object.keys(p).some(k => k.startsWith(pre) && (p[k] || []).includes(action)); }
    return (p[area] || []).includes(action);
  },
  /** Can open the module at all (any area of it) */
  module(u, id) { if (Perms.isAdmin(u)) return true; const p = Perms.of(u); return Object.keys(p).some(k => k.startsWith(id + '.') && (p[k] || []).length); },
  /** Shortcut for the current user */
  me(area, action) { return Perms.can(Perms.current, area, action); },
  /** One-line summary per module, e.g. "Edit · 4 of 9 areas" */
  summary(u, id) {
    if (Perms.isAdmin(u)) return 'Full access';
    const m = PERM_MODULES.find(x => x.id === id); const p = Perms.of(u);
    const areas = m.areas.filter(a => (p[a[0]] || []).length);
    if (!areas.length) return 'No access';
    const write = areas.some(a => (p[a[0]] || []).some(x => x !== 'view' && x !== 'export'));
    return `${write ? 'Can change' : 'View only'} · ${areas.length}/${m.areas.length} areas`;
  }
};

/* =====================================================================
   App registry — home tiles and the sidebar app switcher come from here.
   Add a module: one entry here + its folder (e.g. fleet/index.html).
   ===================================================================== */
function norm(u) {
  u = u || {};
  const admin = Perms.isAdmin(u);
  const cc = u.cc || u.permissions || null;
  return { admin, dw: Perms.module(u, 'dw'), cc, ccAny: Perms.module(u, 'cc'), vc: admin ? 'edit' : (Perms.module(u, 'vc') ? (u.vc_access === 'edit' ? 'edit' : 'view') : 'none'), user: u };
}
const APPS = [
  { id: 'dw', path: 'deposit-waiver/', name: 'Deposit Waiver', full: 'Deposit Waiver Control Center', color: '#6366f1', color2: '#14b8a6',
    desc: 'Waivers, collections, Cardoo claims, matching & account', icon: 'shield', art: 'dw', assets: ['app.js?v=' + ASSET_V],
    keys: 'deposit waiver cardoo claims collections contracts bookings matching dashboard reconciliation profitability',
    access: n => n.dw },
  { id: 'cc', path: 'collection-center/', name: 'Collection Center', full: 'Collection Center', color: '#10b981', color2: '#0d9488',
    desc: 'Cash Vault, Expenses, Received, daily reconciliation & reports', icon: 'cash', art: 'cc', assets: ['js/app.js?v=' + ASSET_V, 'css/cc.css?v=' + ASSET_V],
    keys: 'collection center cash vault expenses received reports refunds reconciliation staff balance rta differences',
    access: n => n.ccAny },
  { id: 'vc', path: 'vehicles/', name: 'Vehicles Center', full: 'Vehicles Center', color: '#0ea5e9', color2: '#6366f1',
    desc: 'Fleet, registrations, Salik tags, rates, status & work orders', icon: 'car', art: 'vc', assets: ['app.js?v=' + ASSET_V, 'vehicles.css?v=' + ASSET_V],
    keys: 'vehicles fleet cars registration mulkiya expiry salik tag rates work orders maintenance plate chassis',
    access: n => n.vc !== 'none' },
  { id: 'cu', path: 'customers/', name: 'Customers Base', full: 'Customers Base', color: '#f97316', color2: '#ec4899',
    desc: 'Customers, documents, companies & additional drivers', icon: 'people', art: 'cu', assets: ['app.js?v=' + ASSET_V, 'countries.js?v=' + ASSET_V, 'customers.css?v=' + ASSET_V],
    keys: 'customers base clients customer profiles emirates id passport driving licence license residents tourists companies corporate additional drivers import excel',
    access: n => Perms.module(n.user, 'cu') },
  { id: 'rs', path: 'rentals/#/reservations', name: 'Reservations', full: 'Reservations', color: '#14b8a6', color2: '#0ea5e9',
    desc: 'New bookings: vehicle, customer, dates & agreed rate, then finalise', icon: 'calendar', art: 'rs', assets: ['app.js?v=' + ASSET_V, 'rentals.css?v=' + ASSET_V],
    keys: 'reservations booking book a car new rental vehicle availability customer rate',
    access: n => Perms.can(n.user, 'ra.reservations') },
  { id: 'ra', path: 'rentals/#/agreements', name: 'Rentals', full: 'Rentals (contracts)', color: '#0ea5e9', color2: '#6366f1',
    desc: 'Contracts due today, renewals, payments, extensions & closing', icon: 'key', art: 'ra', assets: ['app.js?v=' + ASSET_V, 'rentals.css?v=' + ASSET_V],
    keys: 'rental agreements contracts open closed monthly daily renewal extension payment invoice return closing print agreement',
    access: n => Perms.can(n.user, 'ra.agreements') },
  { id: 'tf', path: 'traffic/#/fines', name: 'Traffic Fines', full: 'Traffic Fines', color: '#ef4444', color2: '#f97316',
    desc: 'Dubai Police fines matched to the rental, invoices & customer e-mails', icon: 'alert', art: 'tf', assets: ['app.js?v=' + ASSET_V, 'traffic.css?v=' + ASSET_V],
    keys: 'traffic fines dubai police rta parking tickets violations invoice email customer',
    access: n => Perms.can(n.user, 'tr.fines') },
  { id: 'sl', path: 'traffic/#/salik', name: 'Salik Trips', full: 'Salik Trips', color: '#8b5cf6', color2: '#0ea5e9',
    desc: 'Salik toll trips matched to the rental, invoices & customer e-mails', icon: 'tag', art: 'sl', assets: ['app.js?v=' + ASSET_V, 'traffic.css?v=' + ASSET_V],
    keys: 'salik toll gate trips rta invoice email customer',
    access: n => Perms.can(n.user, 'tr.salik') },
  { id: 'web', path: 'website/', name: 'Website', full: 'Website Control Center', color: '#d3121b', color2: '#26292e',
    desc: 'Public website: cars, photos, prices, offers, pages & requests', icon: 'globe', art: 'web', assets: ['app.js?v=' + ASSET_V, 'website.css?v=' + ASSET_V],
    keys: 'website control center public site online booking listings photos prices offers homepage pages seo google content customers accounts',
    access: n => Perms.module(n.user, 'web') },
  { id: 'ap', path: 'payroll/', name: 'Attendance & Payroll', short: 'Staff & Payroll', full: 'Attendance & Payroll', color: '#0f766e', color2: '#0ea5e9',
    desc: 'Staff, QR attendance, payroll (WPS SIF) & du mobile bills', icon: 'clock', art: 'ap', assets: ['app.js?v=' + ASSET_V, 'payroll.css?v=' + ASSET_V],
    keys: 'attendance payroll salary staff employees wps sif check in check out qr mobile bill du phone',
    access: n => n.admin },
  { id: 'tb', path: 'tools/', name: 'Tools Box', full: 'Tools Box', color: '#8b5cf6', color2: '#f43f5e',
    desc: 'NRM contracts, returning customers, replacement cars, quotations, payment links, PDF', icon: 'wrench', art: 'tb', assets: ['app.js?v=' + ASSET_V, 'tools.css?v=' + ASSET_V],
    keys: 'tools box utilities create link payment link batch csv einvoice pdf tools jpg jpeg png image convert nrm contracts drivers returning customers report replacement car exchange quotation parking messages parking patch salik caryaati',
    access: n => Perms.module(n.user, 'tb') },
  { id: 'users', path: 'users/', name: 'Users & Access', full: 'Users & Access', color: '#a855f7', color2: '#6366f1', system: true,
    desc: 'Create users, sign-ins and detailed access for every module', icon: 'users', art: 'users', assets: ['app.js?v=' + ASSET_V],
    keys: 'users access permissions roles administrator password sign in sessions team staff',
    access: n => n.admin }
];
const Apps = {
  list: APPS,
  norm,
  href: (app) => ROOT + app.path,
  home: () => ROOT,
  forUser: (user) => { const n = norm(user); return APPS.filter(a => a.access(n)); },
  canOpen: (id, user) => { const a = APPS.find(x => x.id === id); return !!a && a.access(norm(user)); },
  /** Older pages called this to draw an "Apps" list in the sidebar; the app switcher replaces it */
  navHtml() { return ''; }
};

/* =====================================================================
   Shell — the same sidebar header (app switcher) and user menu on every
   page. Call PCR.Shell.mount('dw', user) once the user is known.
   Every switcher entry is a real link: Ctrl/⌘+click or middle-click opens
   it in a new tab.
   ===================================================================== */
const roleLabel = u => Perms.isAdmin(u) ? 'Administrator' : (u && u.job_title) || (u && u.role === 'manager' ? 'Manager' : 'User');
const avatarHtml = (u, cls) => u && u.avatar ? `<span class="avatar ${cls || ''} has-img"><img src="${U.esc(u.avatar)}" alt=""></span>`
  : `<span class="avatar ${cls || ''}">${U.esc(U.initials((u && (u.full_name || u.name || u.username)) || '?'))}</span>`;
const Shell = {
  appId: null, user: null, opts: {},
  appIcon(a, cls) { return `<span class="app-ico ${cls || ''}" style="--c1:${a.color};--c2:${a.color2 || a.color}">${icon(a.icon)}</span>`; },
  async mount(appId, user, opts) {
    this.appId = appId; this.opts = opts || {};
    if (!user) { try { API.init(); API.token = API.token || (API.loadSession() || {}).token; user = (await API.rpc('dw_session', { p_token: API.token })).user; } catch (e) { user = null; } }
    this.user = user || {}; Perms.current = this.user;
    this.switcher(); this.userCard();
    const na = $('#navApps'); if (na) na.innerHTML = '';
    if (EMBED) return this.user;                          // v125: opened out of sight by a shared import: no notifications, no background work
    (window.requestIdleCallback || (f => setTimeout(f, 800)))(() => Brand.loadLogo());
    setTimeout(() => Files.sweep(), 6000);   // files still in the database move to Storage, a few at a time
    if (!this._keys) { this._keys = true; this.bindGlobal(); }
    this.hub();
    return this.user;
  },
  /** v118: notifications and the search of the whole of PRS (assets/js/hub.js), loaded when the page is already on the screen */
  hub() {
    if (global.PCR.Notify) return global.PCR.Notify.start();
    if (this._hub) return; this._hub = true;
    // the last known number at once, from this browser tab
    try { const c = JSON.parse(sessionStorage.getItem('prs_nf:' + (this.user.id || this.user.username)) || 'null'), n = c ? c.items.filter(i => !i.read).length : 0; if (n) $$('.nf-num').forEach(b => { b.hidden = false; b.textContent = n > 99 ? '99+' : n; }); } catch (e) { /* */ }
    setTimeout(() => Libs.script(ROOT + 'assets/js/hub.js?v=' + ASSET_V).catch(() => { this._hub = false; }), 350);
  },
  /** v135: "Clear log…" for administrators — [data-logs="key,key"] opens the panel (assets/js/logs.js); after = read the list again */
  logsBtn(keys, cls = 'btn btn-sm') { return Perms.isAdmin(this.user || (API.loadSession() || {}).user) ? `<button type="button" class="${cls}" data-logs="${keys || ''}">${icon('trash')}Clear log…</button>` : ''; },
  async logs(keys, after) { try { await Libs.script(ROOT + 'assets/js/logs.js?v=' + ASSET_V); global.PCR.Logs.open(keys, after); } catch (e) { Toast.err('Could not open', e.message); } },
  find() { if (global.PCR.Find) global.PCR.Find.open(); else { document.addEventListener('pcr:hub', () => global.PCR.Find.open(), { once: true }); this.hub(); } },
  setUser(u) { this.user = Object.assign({}, this.user, u); Perms.current = this.user; this.userCard(); },
  /* Sidebar header: PRS logo + current module; opens the module menu.
     Each entry is a real link (Ctrl/⌘+click, middle-click = new tab) and has its
     own "open in a new tab" button. Keys in the menu: ↑ ↓, Enter, 1–9, Esc. */
  switcher() {
    const head = $('.side-head'); if (!head) return;
    const cur = APPS.find(a => a.id === this.appId) || { name: 'Home', icon: 'home', color: '#64748b' };
    const all = Apps.forUser(this.user);
    const apps = all.filter(a => !a.system), sys = all.filter(a => a.system);
    const home = { id: 'home', path: '', name: 'Home', desc: 'All modules at a glance', icon: 'home', color: '#64748b', color2: '#334155' };
    let n = 0;
    const item = a => {
      const on = a.id === this.appId; n += 1;
      return `<div class="asw-row ${on ? 'on' : ''}">
        <a role="menuitem" class="asw-item" href="${ROOT + a.path}" data-app="${a.id}" data-key="${n}" ${on ? 'aria-current="page"' : ''}>
          ${this.appIcon(a)}<span class="asw-txt"><b>${U.esc(a.name)}</b><small>${U.esc(a.desc)}</small></span>
          ${on ? '<span class="asw-cur">Current</span>' : `<kbd class="asw-key">${n}</kbd>`}
        </a>
        <a class="asw-tab" href="${ROOT + a.path}" target="_blank" rel="noopener" tabindex="-1" title="Open ${U.esc(a.name)} in a new tab" aria-label="Open ${U.esc(a.name)} in a new tab">${icon('external')}</a>
      </div>`;
    };
    const html = `<div class="asw" id="appSwitch">
      <button type="button" class="asw-btn" aria-haspopup="menu" aria-expanded="false" title="Switch module (Alt+M)">
        ${Brand.prsTile('asw-logo')}
        <span class="brand-text"><b>${U.esc(cur.short || cur.name)}</b></span>
        <svg viewBox="0 0 24 24" class="asw-caret"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="asw-menu" role="menu" aria-label="Modules" hidden>
        <div class="asw-head">
          <img class="asw-prs" src="${Brand.prs}" alt="PRS · Premium Rental Solution">
          <div class="asw-org">${Brand.tile('asw-pcr')}<span><small>Powered by</small><b>${U.esc(Brand.company)}</b></span><em class="asw-ver">${VERSION_LABEL}</em></div>
        </div>
        <div class="asw-body">
          ${item(home)}
          <div class="asw-label">Modules</div>
          ${apps.map(item).join('')}
          ${sys.length ? `<div class="asw-label">Administration</div>${sys.map(item).join('')}` : ''}
        </div>
        <div class="asw-foot">
          <span><kbd>Ctrl</kbd>+click · new tab</span><span><kbd>1</kbd>–<kbd>${n}</kbd> open</span><span><kbd>Alt</kbd>+<kbd>M</kbd> menu</span>
        </div>
      </div></div>`;
    const old = head.querySelector('.brand, .asw');
    if (old) old.outerHTML = html; else head.insertAdjacentHTML('afterbegin', PCRAed.mark(html));
    const box = $('#appSwitch'), btn = box.querySelector('.asw-btn'), menu = box.querySelector('.asw-menu');
    btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(menu, btn); });
    menu.addEventListener('keydown', e => {
      if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const a = menu.querySelector(`a.asw-item[data-key="${e.key}"]`); if (a) { e.preventDefault(); a.click(); } return;
      }
      this.menuKeys(e, menu, btn);
    });
    menu.addEventListener('click', e => {
      const a = e.target.closest('a.asw-item');
      if (a && a.dataset.app === this.appId && !(e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); this.close(menu, btn); }
      if (e.target.closest('.asw-tab')) this.close(menu, btn);
    });
  },
  userCard() {
    const foot = $('.side-foot'); if (!foot) return;
    const u = this.user, admin = Perms.isAdmin(u);
    foot.className = 'side-foot';
    foot.innerHTML = PCRAed.mark(`<div class="ucard" id="userCard">
      <button type="button" class="ucard-btn" aria-haspopup="menu" aria-expanded="false" title="Account">
        <span class="nf-av">${avatarHtml(u, 'ucard-av')}<i class="nf-num" hidden></i></span><span class="user-meta"><b id="userName">${U.esc(u.full_name || u.username || '')}</b><small id="userRole">${U.esc(roleLabel(u))}</small></span>
        <svg viewBox="0 0 24 24" class="ucard-caret"><path d="M7 14l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button type="button" class="ucard-bell nf-has" data-nf-open title="Notifications" aria-label="Notifications" aria-haspopup="dialog">${icon('bell')}</button>
      <div class="ucard-menu" role="menu" hidden>
        <div class="ucard-head">${avatarHtml(u, 'ucard-av-lg')}<div><b>${U.esc(u.full_name || u.username || '')}</b><small>@${U.esc(u.username || '')}${u.job_title ? ' · ' + U.esc(u.job_title) : ''}</small><em class="chip ${admin ? 'violet' : 'slate'}">${U.esc(admin ? 'Administrator' : 'User')}</em></div></div>
        <button type="button" role="menuitem" data-nf-open>${icon('bell')}<span>Notifications</span><i class="nf-num in" hidden></i></button>
        <button type="button" role="menuitem" data-u="find">${icon('search')}<span>Search all of PRS<small>Ctrl + Shift + F on every page</small></span></button>
        <a role="menuitem" href="${ROOT}users/#/me">${icon('user')}<span>My account<small>Name, photo, access</small></span></a>
        <a role="menuitem" href="${ROOT}users/#/password">${icon('key')}<span>Change password</span></a>
        ${admin ? `<a role="menuitem" href="${ROOT}users/#/users">${icon('users')}<span>Users &amp; access<small>Create users and set permissions</small></span></a>
        <a role="menuitem" href="${ROOT}users/#/activity">${icon('history')}<span>Sign-in &amp; change log</span></a>` : ''}
        <hr>
        <button type="button" role="menuitem" data-u="theme">${icon(Theme.get() === 'dark' ? 'sun' : 'moon')}<span>${Theme.get() === 'dark' ? 'Light mode' : 'Dark mode'}</span></button>
        <button type="button" role="menuitem" data-u="logout" class="danger">${icon('logout')}<span>Sign out</span></button>
      </div></div>`);
    if (global.PCR && global.PCR.Notify) global.PCR.Notify.badge();
    const btn = foot.querySelector('.ucard-btn'), menu = foot.querySelector('.ucard-menu');
    btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(menu, btn); });
    menu.addEventListener('keydown', e => this.menuKeys(e, menu, btn));
    menu.addEventListener('click', async e => {
      const b = e.target.closest('[data-u]'); if (!b) return;
      this.close(menu, btn);
      if (b.dataset.u === 'theme') { Theme.toggle(); this.userCard(); const tb = $('#themeBtn use'); if (tb) tb.setAttribute('href', Theme.get() === 'dark' ? '#i-sun' : '#i-moon'); }
      if (b.dataset.u === 'find') this.find();
      if (b.dataset.u === 'logout') this.signOut();
    });
  },
  async signOut() {
    if (!(await Modal.confirm('Sign out?', 'You will need your user ID and password to sign in again.', 'Sign out'))) return;
    if (this.opts.onSignOut) return this.opts.onSignOut();
    try { const t = API.token || (API.loadSession() || {}).token; if (t) { API.init(); await API.rpc('dw_logout', { p_token: t }); } } catch (e) { /* already gone */ }
    API.clearSession(); location.replace(ROOT);
  },
  toggle(menu, btn) { const open = menu.hidden; this.closeAll(); if (open) { menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); btn.parentElement.classList.add('open'); const f = menu.querySelector('a,button'); if (f) setTimeout(() => f.focus({ preventScroll: true }), 10); } },
  close(menu, btn) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.parentElement.classList.remove('open'); },
  closeAll() { $$('.asw-menu, .ucard-menu').forEach(m => { if (!m.hidden) { const b = m.parentElement.querySelector('[aria-haspopup]'); this.close(m, b); } }); },
  menuKeys(e, menu, btn) {
    const items = $$('a[role=menuitem],button[role=menuitem]', menu);
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0]).focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); this.close(menu, btn); btn.focus(); }
  },
  bindGlobal() {
    document.addEventListener('click', e => { if (!e.target.closest('.asw, .ucard')) this.closeAll(); });
    document.addEventListener('keydown', e => {
      if (e.altKey && !e.ctrlKey && (e.key === 'm' || e.key === 'M')) { const b = $('#appSwitch .asw-btn'); if (b) { e.preventDefault(); b.click(); } }
      if (e.key === 'Escape') this.closeAll();
      // v118: the search of the whole of PRS. Ctrl+K belongs to the module's own search where it has one
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyF' && e.shiftKey) { e.preventDefault(); this.find(); }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK' && !['dw', 'cc'].includes(this.appId)) { e.preventDefault(); this.find(); }
    });
  },
  /** Hide sidebar links the user cannot view: { viewId: 'dw.area' }. Group titles with nothing left are hidden too. */
  nav(map, attr) {
    attr = attr || 'view';
    $$('#nav a').forEach(a => {
      const area = map[a.dataset[attr]]; if (!area) return;
      const acts = PERM_CATALOG[area] || ['view'];
      a.hidden = !Perms.me(area, acts.includes('view') ? 'view' : acts[0]);
    });
    let group = null, any = false;
    const flush = () => { if (group) group.hidden = !any; };
    $$('#nav > *').forEach(el => { if (el.classList.contains('nav-group')) { flush(); group = el; any = false; } else if (el.tagName === 'A' && !el.hidden) any = true; });
    flush();
  },
  /** Page title: "<view> · <module> · PRS" */
  title(view) { const a = APPS.find(x => x.id === this.appId); document.title = [view, a && a.name, 'PRS'].filter(Boolean).join(' · '); }
};
const VERSION_LABEL = 'v' + ASSET_V;

/* ---------- icons, toasts & modal containers, theme ---------- */
const SPRITE = `<svg width="0" height="0" style="position:absolute;top:0;left:0;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"> <defs> <symbol id="i-gift" viewBox="0 0 24 24"><path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-4-6-4.500-6-2s3 2 6 2zm0 0c1.500-4 6-4.500 6-2s-3 2-6 2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-fuel" viewBox="0 0 24 24"><path d="M4 20V5a1.500 1.500 0 0 1 1.500-1.500h7A1.500 1.500 0 0 1 14 5v15M3 20h12M6.500 7h5v4h-5zM14 11h2a1.500 1.500 0 0 1 1.500 1.500V16a1.500 1.500 0 0 0 3 0V8.500L17.500 5.500" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-road" viewBox="0 0 24 24"><path d="M7 4 3.500 20M17 4l3.500 16M12 4v3M12 10.500v3M12 17v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-t-calendar" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.8"/><path d="M3.5 10h17M8 3v3.6M16 3v3.6"/></g></symbol> <symbol id="i-t-cal-plus" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.8"/><path d="M3.5 9.6h17M8 3v3.6M16 3v3.6M12 12.4v5.2M9.4 15h5.2"/></g></symbol> <symbol id="i-t-car" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5.200 10.800 6.700 6.500A2.100 2.100 0 0 1 8.700 5.100h6.600a2.100 2.100 0 0 1 2 1.400l1.500 4.300M4.800 10.800h14.400a1.800 1.800 0 0 1 1.800 1.800v4.300a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4.300a1.800 1.800 0 0 1 1.800-1.800zM4.400 18v1.400a.9.9 0 0 0 .9.9h.8a.9.9 0 0 0 .9-.9V18M17 18v1.400a.9.9 0 0 0 .9.9h.8a.9.9 0 0 0 .9-.9V18M2.600 9.300h1.700M19.700 9.300h1.700M6.500 14.300h1.700M15.800 14.300h1.700"/></g></symbol> <symbol id="i-t-gauge" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.800 19.400 5.600 18.900A9.200 9.200 0 1 1 18.400 18.900l-1.200.5M12 5.800v1.300M5.200 12.500h1.300M17.500 12.500h1.300M7.200 7.700l.9.9M16.800 7.700l-.6.6"/><path d="M10.900 14.300 15.200 9.600 12.600 15.300z" fill="currentColor"/></g></symbol> <symbol id="i-t-coins" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="15.200" cy="5.300" rx="5.800" ry="2.300"/><path d="M21 5.300v9.600c0 1-1.500 1.800-3.600 2.100M21 8.500c0 1-1.500 1.900-3.600 2.200M21 11.700c0 1-1.500 1.900-3.600 2.200M9.400 5.300v1.500"/><ellipse cx="8.800" cy="10.300" rx="5.800" ry="2.300"/><path d="M3 10.300v8.300c0 1.300 2.600 2.300 5.800 2.300s5.800-1 5.800-2.300v-8.300M3 13.100c0 1.300 2.600 2.300 5.800 2.300s5.800-1 5.800-2.300M3 15.900c0 1.300 2.600 2.300 5.800 2.300s5.800-1 5.800-2.300"/></g></symbol> <symbol id="i-t-user" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7.600" r="4"/><path d="M4.200 20.600v-1a5.300 5.300 0 0 1 5.300-5.300h5a5.300 5.300 0 0 1 5.300 5.300v1z"/></g></symbol> <symbol id="i-t-user-plus" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.300" cy="7.800" r="3.800"/><path d="M2.600 20.200v-.8a5.200 5.200 0 0 1 5.200-5.200h3a5.200 5.200 0 0 1 5.200 5.200v.8M19.400 8.300v5.400M16.700 11h5.400"/></g></symbol> <symbol id="i-t-building" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.500 20V5.600A1.600 1.600 0 0 1 6.100 4h8.300A1.600 1.600 0 0 1 16 5.600V20M16 6.600l2.600 1a1.600 1.600 0 0 1 1.100 1.500V20M2.600 20h18.800M7.700 8.400h5.100M7.700 11.800h5.100M7.700 15.200h5.100"/></g></symbol> <symbol id="i-t-doc" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3.500H7.200a1.900 1.900 0 0 0-1.900 1.900v13.200a1.900 1.900 0 0 0 1.900 1.900h9.600a1.900 1.900 0 0 0 1.900-1.900V8.200zM14 3.500v4.700h4.700M9 12.500h6M9 16h6"/></g></symbol> <symbol id="i-t-search" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.800" cy="10.800" r="6.800"/><path d="M20.300 20.300l-4.600-4.600"/></g></symbol> <symbol id="i-t-clock" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.700"/><path d="M12 7v5.200l3.100 1.500"/></g></symbol> <symbol id="i-t-sliders" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h4.300M12.300 8H21M3 16h8.700M16.700 16H21"/><circle cx="9.800" cy="8" r="2.500"/><circle cx="14.200" cy="16" r="2.500"/></g></symbol> <symbol id="i-t-xc" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.700"/><path d="M9.200 9.200l5.600 5.600M14.800 9.200l-5.600 5.600"/></g></symbol> <symbol id="i-t-bell" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.200 9.500a5.800 5.800 0 0 1 11.600 0c0 4.700 2.200 6.800 2.200 6.800H4s2.200-2.100 2.200-6.800M9.900 19.500a2.200 2.200 0 0 0 4.200 0"/></g></symbol> <symbol id="i-t-print" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8V4.500A1 1 0 0 1 8 3.500h8a1 1 0 0 1 1 1V8M7 17H5.200a1.800 1.800 0 0 1-1.800-1.800V9.800A1.800 1.800 0 0 1 5.200 8h13.600a1.800 1.800 0 0 1 1.800 1.800v5.400a1.800 1.800 0 0 1-1.800 1.800H17"/><rect x="7" y="13.300" width="10" height="7.200" rx="1"/><path d="M17 10.800h.02"/></g></symbol> <symbol id="i-t-edit" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.200 19.800l1-4.300L15.900 4.800a1.900 1.900 0 0 1 2.700 0l.6.6a1.900 1.900 0 0 1 0 2.700L8.500 18.800zM14 6.700l3.300 3.300"/></g></symbol> <symbol id="i-t-check" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.800 12.600l4.700 4.700L19.700 7"/></g></symbol> <symbol id="i-t-plus" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.500v15M4.500 12h15"/></g></symbol> <symbol id="i-t-download" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11.200M7.600 11 12 15.400l4.400-4.400M4.300 15v3.200A1.900 1.900 0 0 0 6.200 20h11.600a1.900 1.900 0 0 0 1.900-1.800V15"/></g></symbol> <symbol id="i-t-down" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.500 9.500l5.500 5.500 5.500-5.500"/></g></symbol> <symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-lock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 018 0v3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-eye-off" viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6M9.9 9.9a3 3 0 004.2 4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-arrow-right" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-grid" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="3" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="14" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="14" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-wallet" viewBox="0 0 24 24"><path d="M3 7a2 2 0 012-2h13v4M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="14.5" r="1.4" fill="currentColor"/></symbol> <symbol id="i-file-check" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 14l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-radar" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 12l6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-doc" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 13h6M9 17h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-receipt" viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8h6M9 12h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" fill="none" stroke="currentColor" stroke-width="1.8"/></symbol> <symbol id="i-logout" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-sidebar" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 4v16" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M21 12a9 9 0 01-15.5 6.3M3 12a9 9 0 0115.5-6.3M21 4v5h-5M3 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-bell" viewBox="0 0 24 24"><path d="M6 8a6 6 0 1112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 003.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 15H4a1 1 0 01-1-1V4a1 1 0 011-1h10a1 1 0 011 1v1" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-pdf" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5" fill="none" stroke="currentColor" stroke-width="2"/><text x="12" y="17.5" font-size="6.2" font-family="Arial" font-weight="700" text-anchor="middle" fill="currentColor">PDF</text></symbol> <symbol id="i-xls" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v5h5M9 12l6 6M15 12l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-phone" viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-mail" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 7l8.5 6 8.5-6" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-whatsapp" viewBox="0 0 24 24"><path d="M12 3a9 9 0 00-7.8 13.5L3 21l4.6-1.2A9 9 0 1012 3z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8.6 8.4c.2-.5.5-.5.8-.5h.5c.2 0 .4 0 .6.5l.7 1.7c.1.2.1.4 0 .6l-.4.6c-.1.2-.1.4 0 .6.6 1 1.4 1.8 2.4 2.4.2.1.4.1.6 0l.6-.5c.2-.2.4-.2.6-.1l1.7.8c.3.1.4.3.4.5 0 .5-.2 1.4-1.2 1.8-.9.4-2.2.2-3.9-.8a10 10 0 01-3.3-3.4c-.9-1.5-.8-2.8-.1-3.6" fill="currentColor"/></symbol> <symbol id="i-layers" viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 13l9 5 9-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-wand" viewBox="0 0 24 24"><path d="M4 20L15 9M14 4v3M18 6l-2 2M20 10h-3M12 6l2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></symbol> <symbol id="i-chevron" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-filter" viewBox="0 0 24 24"><path d="M4 5h16l-6 8v5l-4 2v-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 3l10 18H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4M12 17.5v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6M12 7.5v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-send" viewBox="0 0 24 24"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-calendar" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 5v14M15 5v14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></symbol> <symbol id="i-car" viewBox="0 0 24 24"><path d="M5 16V11l2-5h10l2 5v5M3 16h18v3H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="7.5" cy="13.5" r="1" fill="currentColor"/><circle cx="16.5" cy="13.5" r="1" fill="currentColor"/></symbol> <symbol id="i-sparkle" viewBox="0 0 24 24"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-external" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-database" viewBox="0 0 24 24"><ellipse cx="12" cy="5.5" rx="8" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-chart" viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-swap" viewBox="0 0 24 24"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-note" viewBox="0 0 24 24"><path d="M5 4h14v11l-5 5H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 20v-5h5M8 9h8M8 13h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-home" viewBox="0 0 24 24"><path d="M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-cash" viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 9.5v5M18 9.5v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-more" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></symbol> <symbol id="i-out" viewBox="0 0 24 24"><path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-in" viewBox="0 0 24 24"><path d="M17 7L7 17M15 17H7V9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-pie" viewBox="0 0 24 24"><path d="M12 3a9 9 0 109 9h-9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M15 3.5A9 9 0 0120.5 9H15z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-coins" viewBox="0 0 24 24"><ellipse cx="9" cy="7" rx="6" ry="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7M9 14v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.6-2.4-2.9-5.5-3" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-wrench" viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 00-5.4 5.4L3.5 17.5a2.1 2.1 0 003 3l5.8-5.8a4 4 0 005.4-5.4l-2.6 2.6-2.8-.4-.4-2.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></symbol> <symbol id="i-tag" viewBox="0 0 24 24"><path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="7.5" cy="7.5" r="1.5" fill="currentColor"/></symbol> <symbol id="i-gauge" viewBox="0 0 24 24"><path d="M4.9 19A9 9 0 1119.1 19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 13l4-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="13" r="1.6" fill="currentColor"/></symbol> <symbol id="i-print" viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><rect x="6" y="14" width="12" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-key" viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.7 12.3L20 3m-3 3l2.5 2.5M14 9l2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-flag" viewBox="0 0 24 24"><path d="M5 21V4m0 0h11l-2 4 2 4H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-list" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.3" fill="currentColor"/><circle cx="4.5" cy="12" r="1.3" fill="currentColor"/><circle cx="4.5" cy="18" r="1.3" fill="currentColor"/></symbol> <symbol id="i-edit" viewBox="0 0 24 24"><path d="M4 20h4l10.5-10.5a2.8 2.8 0 00-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M13.5 6.5l4 4" stroke="currentColor" stroke-width="2"/></symbol> <symbol id="i-history" viewBox="0 0 24 24"><path d="M3 12a9 9 0 103-6.7L3 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3v5h5M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol> <symbol id="i-csv" viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v6h6M8 13h8M8 17h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-users" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="17" cy="9" r="2.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 14.2c2.4.1 4 1.5 4.5 4.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-unlock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 017.6-1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-scale" viewBox="0 0 24 24"><path d="M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 006 0zM18 8l-3 6a3 3 0 006 0z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></symbol> <symbol id="i-people" viewBox="0 0 24 24"><circle cx="12" cy="7.5" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5.5 20c.7-3.6 3.3-5.6 6.5-5.6s5.8 2 6.5 5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.8" cy="10" r="2.1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M1.5 17.5c.4-2 1.6-3.2 3.3-3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="19.2" cy="10" r="2.1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M22.5 17.5c-.4-2-1.6-3.2-3.3-3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></symbol> <symbol id="i-idcard" viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="11" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.2 16c.6-1.6 1.8-2.4 3.3-2.4s2.7.8 3.3 2.4M14.5 10h4.5M14.5 13.5h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></symbol> <symbol id="i-building" viewBox="0 0 24 24"><path d="M4 21V5a2 2 0 012-2h8a2 2 0 012 2v16M16 9h2a2 2 0 012 2v10M2.5 21h19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 7h4M8 11h4M8 15h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-globe" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.6 2.7 3.8 5.7 3.8 9s-1.2 6.3-3.8 9c-2.6-2.7-3.8-5.7-3.8-9S9.4 5.7 12 3z" fill="none" stroke="currentColor" stroke-width="1.8"/></symbol> <symbol id="i-steering" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.3 10.5c3 .6 5.8.6 8.7 0s5.7-.6 8.7 0M10.6 13.8L8 20.5M13.4 13.8l2.6 6.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></symbol> <symbol id="i-passport" viewBox="0 0 24 24"><rect x="5" y="2.5" width="14" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.8 10h6.4M12 6.8c.9.9 1.3 2 1.3 3.2s-.4 2.3-1.3 3.2c-.9-.9-1.3-2-1.3-3.2s.4-2.3 1.3-3.2M9 17h6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></symbol> <symbol id="i-user-plus" viewBox="0 0 24 24"><circle cx="9.5" cy="8" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 20c.8-3.6 3.4-5.6 6.5-5.6 1.3 0 2.5.3 3.5 1M18 13v6M15 16h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> <symbol id="i-archive" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="5" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 9v10a2 2 0 002 2h10a2 2 0 002-2V9M10 13h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></symbol> </defs> </svg>`;
function mountShell() {
  if (!document.getElementById('pcrSprite')) document.body.insertAdjacentHTML('afterbegin', PCRAed.mark(SPRITE.replace('<svg ', '<svg id="pcrSprite" ')));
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

// Dropdowns (.dd > .dd-menu) are placed with fixed coordinates while open, so a card, table, panel or side panel
// with hidden overflow can not clip them; they open upwards / shift left when there is no room below / right.
// Works with every module's own open/close code: only the position is set here (v58).
const DDFloat = (() => {
  const pad = 8, gap = 6;
  const place = menu => {
    const dd = menu.closest('.dd'), btn = dd && (dd.querySelector(':scope > .btn, :scope > button') || dd);
    if (!btn) return;
    if (!menu.classList.contains('dd-float')) menu.classList.add('dd-float'); menu.style.left = '0px'; menu.style.top = '0px'; menu.style.maxHeight = '';
    // an ancestor with transform / filter makes "fixed" relative to it: measure and correct
    const probe = document.createElement('i'); probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden';
    dd.appendChild(probe); const o = probe.getBoundingClientRect(); probe.remove();
    const r = btn.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, w = menu.offsetWidth;
    let h = menu.offsetHeight;
    if (h > vh - pad * 2) { menu.style.maxHeight = (vh - pad * 2) + 'px'; h = vh - pad * 2; }
    let left = dd.classList.contains('dd-left') ? Math.min(r.left, vw - w - pad) : r.right - w; if (left < pad) left = Math.min(r.left, vw - w - pad); left = Math.max(pad, left);   // .dd-left: line up with the button's left edge
    let top = r.bottom + gap;
    if (top + h > vh - pad) { const up = r.top - gap - h; top = up >= pad ? up : Math.max(pad, vh - pad - h); }
    menu.style.left = (left - o.left) + 'px'; menu.style.top = (top - o.top) + 'px';
  };
  const reset = menu => { if (!menu.classList.contains('dd-float')) return; menu.classList.remove('dd-float'); menu.style.left = menu.style.top = menu.style.maxHeight = ''; };
  const sync = () => $$('.dd-menu').forEach(m => { const dd = m.closest('.dd'); if (dd && dd.classList.contains('open')) place(m); else reset(m); });
  let raf = 0; const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); };
  document.addEventListener('click', e => { if (!(e.target.closest && e.target.closest('.dd'))) $$('.dd.open').forEach(d => d.classList.remove('open')); later(); }, true);
  document.addEventListener('keydown', later, true);
  window.addEventListener('resize', () => $$('.dd.open').forEach(d => d.classList.remove('open')) || later());
  document.addEventListener('scroll', e => { if (e.target.closest && e.target.closest('.dd-menu')) return; if ($('.dd.open')) { $$('.dd.open').forEach(d => d.classList.remove('open')); later(); } }, true);
  new MutationObserver(later).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
  return { sync };
})();

/* ---------- DateQuick (v133): a future date with one click — ‹ day › and After 1 week, 2 weeks, 1 month, 3 months ----------
   DateQuick.html('<input class="input" type="date" name="…" min="…">') gives the box; it works wherever it is put in the page.
   The date box keeps its name, min and events (input + change), so forms read it as before. */
const DateQuick = {
  Q: [['7d', '1 week'], ['14d', '2 weeks'], ['1m', '1 month'], ['3m', '3 months']],
  today: () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()),
  /** iso date + '7d' | '-1d' | '1m' (31 Jan + 1 month = 28 / 29 Feb) */
  add(iso, step) { const n = parseInt(step, 10), d = new Date(iso + 'T12:00:00Z'); if (/m$/.test(step)) { const k = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(k, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); } else d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); },
  hint(iso) { if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return ''; const n = Math.round((Date.parse(iso) - Date.parse(DateQuick.today())) / 864e5); return `${new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })} · ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 0 ? `in ${n} days` : `${-n} day${n === -1 ? '' : 's'} ago`}`; },
  html(input) { const v = (/ value="(\d{4}-\d{2}-\d{2})"/.exec(input) || [])[1] || ''; return `<div class="dq"><div class="dq-in"><button type="button" class="dq-s" data-dq="-1d" title="One day earlier" aria-label="One day earlier">${icon('chevron')}</button>${input}<button type="button" class="dq-s next" data-dq="1d" title="One day later" aria-label="One day later">${icon('chevron')}</button></div><div class="dq-q"><span>After</span>${DateQuick.Q.map(([k, l]) => `<button type="button" data-dq="${k}">${l}</button>`).join('')}</div><small class="dq-h">${DateQuick.hint(v)}</small></div>`; }
};
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-dq]'); if (!b) return; const i = b.closest('.dq').querySelector('input[type="date"]'), step = b.dataset.dq, t = DateQuick.today(); if (!i || i.disabled) return;
  let v = /^-?1d$/.test(step) && i.value ? DateQuick.add(i.value, step) : DateQuick.add(t, step === '-1d' ? '1d' : step); if (i.min && v < i.min) v = i.min;
  i.value = v; ['input', 'change'].forEach(k => i.dispatchEvent(new Event(k, { bubbles: true })));
});
['input', 'change'].forEach(k => document.addEventListener(k, e => { const w = e.target.type === 'date' && e.target.closest('.dq'); if (!w) return; w.querySelector('.dq-h').textContent = DateQuick.hint(e.target.value); const t = DateQuick.today(); w.querySelectorAll('.dq-q button').forEach(b => b.classList.toggle('on', DateQuick.add(t, b.dataset.dq) === e.target.value)); }));

// Older module code calls these names (shared/apps.js); keep them working
const compat = { HOME: ROOT, navHtml: () => '', canOpen: (id, u) => Apps.canOpen(id, u), appsFor: u => Apps.forUser(u), norm: u => Apps.norm(u) };

/* ---------- v89: start-up skeleton — instead of a logo splash, a signed-in user sees the page's layout (sidebar,
   header, KPI cards, table rows) shimmering until the module has its data. The module removes #boot as before. ---------- */
(function bootSkeleton() {
  try {
    const b = document.getElementById('boot');
    const inModule = /\/(deposit-waiver|collection-center|vehicles|customers|rentals|traffic|users|payroll)\//.test(location.pathname);
    if (!b || !inModule || b.dataset.skel) return;
    let s = null; try { s = JSON.parse(sessionStorage.getItem(STORE_KEY) || localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { /* */ }
    if (!s || !s.token) return;                       // signing in: keep the logo
    let collapsed = false; try { collapsed = localStorage.getItem('dw_side') === 'collapsed'; } catch (e) { /* */ }
    const bar = (w, h = 12, extra = '') => `<div class="skeleton" style="width:${w};height:${h}px;${extra}"></div>`;
    b.dataset.skel = '1'; b.classList.add('boot-skel'); if (collapsed) b.classList.add('collapsed');
    b.innerHTML = PCRAed.mark(`<aside class="bs-side"><div class="bs-brand">${bar('34px', 34, 'border-radius:10px')}${bar('90px', 12)}</div>
        ${Array.from({ length: 9 }, (_, i) => `<div class="bs-nav">${bar('18px', 18, 'border-radius:6px')}${bar(`${60 + (i * 23) % 70}px`, 10)}</div>`).join('')}</aside>
      <main class="bs-main"><header class="bs-top">${bar('34px', 34, 'border-radius:10px')}<div>${bar('180px', 16)}${bar('260px', 10, 'margin-top:7px')}</div><span></span>${bar('220px', 34, 'border-radius:10px')}${bar('34px', 34, 'border-radius:10px')}</header>
        <div class="bs-body"><div class="bs-kpis">${Array.from({ length: 4 }, () => `<div class="bs-card">${bar('40%', 10)}${bar('55%', 24, 'margin-top:12px')}${bar('70%', 9, 'margin-top:10px')}</div>`).join('')}</div>
        <div class="bs-card bs-table">${bar('100%', 34, 'border-radius:10px')}${Array.from({ length: 9 }, () => bar('100%', 26, 'margin-top:10px')).join('')}</div></div></main>`);
  } catch (e) { /* the logo stays */ }
})();

global.PCR = Object.assign({ ROOT, EMBED, VERSION: 'v' + ASSET_V, CONFIG, MONTHS, MON_SHORT, U, API, STORE_KEY, $, $$, icon, Toast, Modal, Skel, FileView, Cache, Sync, Files, DataTable, Time12, DateQuick, Prefs, Exporter, Libs, LinkBatch, Service, vehicleUse, Contact, Apps, Theme, mountShell, Brand, Perms, Shell, avatarHtml, DDFloat, can: (a, x) => Perms.me(a, x) }, compat);
})(window);
