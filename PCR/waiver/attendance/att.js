/* =====================================================================
   PRS · Staff attendance page (attendance/att.js, v83) — PUBLIC page, opened by the office QR code
   <PRS>/attendance/#q=<key>   (the key is after "#", never sent to a web server)
   This phone / browser keeps a random device key (256-bit, made here): in local storage, IndexedDB and a
   cookie, so clearing one of them does not lose it. Only its SHA-256 is stored in the database.
   It is a browser key, not a hardware ID: if this browser's data is cleared, the phone must be registered again.
   First scan: name → registration request (an administrator approves it and chooses the employee).
   Approved: Check In / Check Out — the phone's GPS position is required and checked in the database
   (distance to the office, accuracy, age of the reading); the time is the server's.
   Database functions: pub_att_hello, pub_att_register, pub_att_mark (migrations/SQL_054.sql; v90 SQL_062: check-out away
   from the office is recorded, flagged and waits for an administrator's approval).
   ===================================================================== */
(function (global) {
'use strict';
const { API } = global.PCR;
const box = document.getElementById('atBody'), clock = document.getElementById('atClock');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SK = 'pcr_att_q', DK = 'pcr_att_dev';
let qr = (/[#&]q=([0-9a-f]{48})/.exec(location.hash) || [])[1] || '';
// v90: the key is also kept on this phone, so the page opens again later from anywhere (e.g. a driver checking out on
// a delivery) without scanning. Check-in is still only accepted at the office (the location is checked by the database).
try { if (qr) { sessionStorage.setItem(SK, qr); localStorage.setItem(SK, qr); } else qr = sessionStorage.getItem(SK) || localStorage.getItem(SK) || ''; } catch (e) { /* private mode */ }
if (location.hash) history.replaceState(null, '', location.pathname);
let skew = 0;   // server − phone clock (ms), only for the clock shown on the page

const call = async (fn, p) => { try { return await API.rpc(fn, p); } catch (e) { throw new Error(/permission|function|schema/i.test(e.message) ? 'The attendance service is not available right now. Please try again later.' : e.message); } };
const tm = s => { if (!s) return ''; const m = /T?(\d{2}):(\d{2})/.exec(String(s).slice(10)); if (!m) return ''; let h = +m[1]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${m[2]} ${ap}`; };
const tick = () => { const d = new Date(Date.now() + skew); clock.textContent = d.toLocaleString('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' · UAE'; };
setInterval(tick, 1000); tick();

/* ---------- device key: random, kept in three places ---------- */
const idb = (mode, val) => new Promise(res => {
  try {
    const r = indexedDB.open('pcr_att', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { try { const tx = r.result.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite'), st = tx.objectStore('kv');
      const q = mode === 'get' ? st.get(DK) : st.put(val, DK); q.onsuccess = () => res(mode === 'get' ? q.result : true); q.onerror = () => res(null); } catch (e) { res(null); } };
    r.onerror = () => res(null);
  } catch (e) { res(null); }
});
const cookie = () => (/(?:^|;\s*)pcr_att_dev=([A-Za-z0-9_-]{43,128})/.exec(document.cookie) || [])[1] || null;
async function deviceKey(create) {
  let k = null;
  try { k = localStorage.getItem(DK); } catch (e) { /* */ }
  if (!k) k = await idb('get');
  if (!k) k = cookie();
  if (!k && create) {
    const b = new Uint8Array(32); crypto.getRandomValues(b);
    k = btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  if (k && /^[A-Za-z0-9_-]{43,128}$/.test(k)) {
    try { localStorage.setItem(DK, k); } catch (e) { /* */ }
    await idb('put', k);
    try { document.cookie = `pcr_att_dev=${k}; max-age=315360000; path=/; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`; } catch (e) { /* */ }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* */ }
    return k;
  }
  return null;
}
const info = () => ({ ua: navigator.userAgent, platform: navigator.platform || '', lang: navigator.language || '', screen: `${screen.width}×${screen.height}`,
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '', touch: navigator.maxTouchPoints || 0, cores: navigator.hardwareConcurrency || 0 });

const fail = (title, text) => { box.innerHTML = `<div class="at-msg bad"><h1>${esc(title)}</h1><p>${esc(text)}</p></div>`; };

async function start() {
  if (!qr) return fail('Scan the office QR code', 'Open this page by scanning the attendance QR code at the office entrance with your phone camera.');
  const key = await deviceKey(false);
  let d; try { d = await call('pub_att_hello', { p_qr: qr, p_token: key || '' }); } catch (e) { return fail('Something went wrong', e.message); }
  if (!d || !d.ok) { try { sessionStorage.removeItem(SK); localStorage.removeItem(SK); } catch (e) { /* */ } return fail('This QR code is not valid', 'It may have been replaced. Please scan the current QR code at the office.'); }
  if (d.server_time) skew = new Date(d.server_time + '+04:00').getTime() - Date.now();
  if (d.state === 'approved') return approved(d, key);
  if (d.state === 'pending') return box.innerHTML = `<div class="at-msg"><div class="at-ico wait">⏳</div><h1>Waiting for approval</h1><p>Your registration request${d.name ? ` as <b>${esc(d.name)}</b>` : ''} was sent. Once the administrator approves this phone, scan the QR code again to check in.</p><button class="at-btn" id="atAgain">Check again</button></div>`, document.getElementById('atAgain').onclick = start;
  register(d.state);
}

function register(state) {
  box.innerHTML = `${state === 'rejected' ? '<div class="at-note bad">Your last request was not approved. Please speak to the administrator before sending a new one.</div>' : ''}
    ${state === 'revoked' ? '<div class="at-note bad">This phone is no longer approved for attendance. Send a new request if you need it again.</div>' : ''}
    <h1>Register this phone</h1><p>First time here? Enter your full name. The administrator will approve this phone for you; after that, this page shows your Check In and Check Out.</p>
    <label class="at-field">Your full name<input id="atName" autocomplete="name" maxlength="80" placeholder="As on your Emirates ID"></label>
    <button class="at-btn primary" id="atReg">Submit Registration Request</button><div class="at-err" id="atErr" hidden></div>
    <p class="at-small">This phone gets a private random key, saved in this browser. Please don't clear this browser's data or use private / incognito mode — otherwise the phone has to be approved again.</p>`;
  document.getElementById('atReg').onclick = async e => {
    const btn = e.target, err = document.getElementById('atErr'), name = document.getElementById('atName').value.trim();
    err.hidden = true;
    if (name.length < 2) { err.textContent = 'Enter your full name.'; err.hidden = false; return; }
    btn.disabled = true; btn.innerHTML = '<span class="at-spin w"></span>Sending…';
    try {
      const key = await deviceKey(true);
      if (!key) throw new Error('This browser does not allow saving data, so the phone cannot be registered. Turn off private / incognito mode and try again.');
      const r = await call('pub_att_register', { p_qr: qr, p_token: key, p_name: name, p_info: info() });
      if (!r.ok) throw new Error(r.message || 'The request could not be sent.');
      start();
    } catch (x) { btn.disabled = false; btn.textContent = 'Submit Registration Request'; err.textContent = x.message; err.hidden = false; }
  };
}

function approved(d, key) {
  const t = d.today || {}, inAt = t.in_at, outAt = t.out_at;
  box.innerHTML = `<div class="at-who"><span class="at-av">${esc((d.name || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join(''))}</span><div><b>${esc(d.name)}</b><small>${esc(d.emp_uid || '')}</small></div></div>
    <div class="at-today"><div class="${inAt ? 'done' : ''}"><small>Check in</small><b>${inAt ? tm(inAt) : '—'}</b></div><div class="${outAt ? 'done' : ''}"><small>Check out</small><b>${outAt ? tm(outAt) : '—'}</b>${outAt && t.out_review === 'pending' ? '<i class="at-pend">⚠ outside the office · waiting for approval</i>' : ''}</div></div>
    <div class="at-acts"><button class="at-big in" data-k="in" ${inAt ? 'disabled' : ''}><span>CHECK IN</span><small>${inAt ? 'done today' : `office hours ${esc(d.work_start)} – ${esc(d.work_end)}`}</small></button>
      <button class="at-big out" data-k="out" ${!inAt || outAt ? 'disabled' : ''}><span>CHECK OUT</span><small>${outAt ? 'done today' : !inAt ? 'check in first' : 'when you leave'}</small></button></div>
    <div class="at-status" id="atStat" hidden></div>
    <p class="at-small">Your location is required. <b>Check in</b> only at the office (within ${esc(d.radius_m)} m of ${esc(d.office)}). <b>Check out</b> from anywhere — away from the office it is recorded with your location and the administrator must approve it.</p>`;
  box.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => mark(b.dataset.k, key, d); });
}

/* ---------- location: high accuracy, fresh; the best of a few readings ---------- */
function locate(maxAcc) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(Object.assign(new Error('This phone / browser cannot share its location. Use the phone\'s normal browser (Chrome or Safari) with location turned on.'), { code: 'nogeo' }));
    if (!global.isSecureContext) return reject(Object.assign(new Error('Location needs a secure (https) page.'), { code: 'insecure' }));
    let best = null, n = 0, done = false, id = null;
    const finish = (e) => { if (done) return; done = true; if (id != null) navigator.geolocation.clearWatch(id); clearTimeout(tmr); if (best) resolve(Object.assign(best, { samples: n })); else reject(e); };
    const tmr = setTimeout(() => finish(Object.assign(new Error('Could not get your location in time. Turn on GPS / precise location, move near a window and try again.'), { code: 3 })), 25000);
    id = navigator.geolocation.watchPosition(p => {
      n++;
      if (!best || p.coords.accuracy < best.coords.accuracy) best = p;
      if (best.coords.accuracy <= Math.min(maxAcc, 30) || (n >= 3 && best.coords.accuracy <= maxAcc)) finish();
    }, e => finish(e), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    setTimeout(() => { if (best) finish(); }, 8000);   // after 8 s send the best reading; the server says if it is not accurate enough
  });
}
const geoMsg = e => e && e.code === 1 ? 'Location permission is required. Allow location for this page (browser settings → Site settings → Location), then try again.'
  : e && e.code === 2 ? 'Your location is not available. Turn on GPS / Location services and try again.'
  : (e && e.message) || 'Could not get your location.';

async function mark(kind, key, d) {
  const st = document.getElementById('atStat'), btns = box.querySelectorAll('[data-k]');
  btns.forEach(b => { b.disabled = true; });
  st.hidden = false; st.className = 'at-status'; st.innerHTML = '<span class="at-spin"></span>Getting your location…';
  let pos;
  try { pos = await locate(Number(d.max_accuracy_m) || 100); }
  catch (e) { st.className = 'at-status bad'; st.textContent = geoMsg(e); return setTimeout(() => approved(d, key), 6000); }
  const c = pos.coords;
  st.innerHTML = `<span class="at-spin"></span>Checking (±${Math.round(c.accuracy)} m)…`;
  try {
    const r = await call('pub_att_mark', { p_qr: qr, p_token: key, p_kind: kind, p_lat: c.latitude, p_lng: c.longitude, p_accuracy: c.accuracy,
      p_pos_at: new Date(pos.timestamp).toISOString(), p_info: Object.assign(info(), { samples: pos.samples, altitude: c.altitude, speed: c.speed, heading: c.heading, alt_acc: c.altitudeAccuracy }) });
    if (!r.ok) {
      st.className = 'at-status bad'; st.textContent = r.message || 'Not recorded.';
      if (r.today) d.today = r.today;
      return setTimeout(() => approved(d, key), r.reason === 'location' ? 8000 : 5000);
    }
    d.today = r.today;
    const far = m => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
    box.innerHTML = r.remote
      ? `<div class="at-msg ok pend"><div class="at-ico">⚠</div><h1>Checked out — outside the office</h1><p class="at-time">${tm(r.at)}</p><p>${esc(r.name)} · ${far(r.distance_m)} from the office</p><p class="at-note">Your check-out time and location are recorded. Because you were not at the office, the administrator must approve it.</p><button class="at-btn" id="atBack">Done</button></div>`
      : `<div class="at-msg ok"><div class="at-ico">✓</div><h1>${kind === 'in' ? 'Checked in' : 'Checked out'}</h1><p class="at-time">${tm(r.at)}</p><p>${esc(r.name)} · ${far(r.distance_m)} from the office</p><button class="at-btn" id="atBack">Done</button></div>`;
    document.getElementById('atBack').onclick = () => approved(d, key);
  } catch (e) { st.className = 'at-status bad'; st.textContent = e.message; setTimeout(() => approved(d, key), 6000); }
}

// the QR scanned again while this page is still open: only the "#q=" part changes, so start again
window.addEventListener('hashchange', () => {
  const k = (/[#&]q=([0-9a-f]{48})/.exec(location.hash) || [])[1]; if (!k) return;
  qr = k; try { sessionStorage.setItem(SK, qr); localStorage.setItem(SK, qr); } catch (e) { /* */ } history.replaceState(null, '', location.pathname);
  box.innerHTML = '<div class="at-load"><span class="at-spin"></span>Opening…</div>'; start();
});
// coming back to the tab (e.g. after the administrator approved): refresh what is shown
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !box.querySelector('.at-status:not([hidden]), .at-spin, #atName')) start(); });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
