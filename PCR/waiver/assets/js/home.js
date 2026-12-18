/* =====================================================================
   PRS · Premium Rental Solution — home page (assets/js/home.js)
   Sign-in for every module + the launcher with one tile per module.
   Links:  /                       home (sign in when needed)
           /?next=vehicles/#/fleet come back to a module after sign-in
           /?expired=1             session ended — sign in again
           /?denied=cc             tried to open a module without access
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, Apps, Theme, ROOT, Brand, Perms, Prefs } = window.PCR;

// Old deep links (index.html#/dashboard) belong to the Deposit Waiver module now
const legacy = location.hash.replace(/^#\/?/, '');
if (legacy && legacy !== 'home') { location.replace(ROOT + 'deposit-waiver/#/' + legacy); return; }

const params = new URLSearchParams(location.search);
// Only module paths are accepted as "next" (no open redirects)
const NEXT = (function () { const n = params.get('next') || ''; return /^[a-z][a-z0-9-]*\/(#[^\s]*)?$/.test(n) ? n : ''; })();
let user = null, company;

function hideBoot() { const b = $('#boot'); if (!b) return; b.classList.add('out'); setTimeout(() => b.remove(), 350); }
function cleanUrl() { if (location.search || location.hash) history.replaceState(null, '', ROOT); }

/* ---------------------------- sign in ---------------------------- */
function showLogin(msg) {
  showHome.typed = '';   // v103: the search text of the previous user is not kept
  $('#home').hidden = true; $('#login').hidden = false;
  document.title = 'Sign in · PRS · Premium Rental Solution';
  if (msg) loginError(msg);
  setTimeout(() => { const u = $('#loginUser'); if (u) (u.value ? $('#loginPass') : u).focus(); }, 60);
}
function loginError(msg) {
  const el = $('#loginError');
  el.innerHTML = `${icon('alert')}<span>${U.esc(msg)}</span>`; el.hidden = false;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
}
function bindLogin() {
  const f = $('#loginForm'), pass = $('#loginPass');
  $('#passToggle').addEventListener('click', () => {
    const show = pass.type === 'password'; pass.type = show ? 'text' : 'password';
    $('#passToggle').innerHTML = icon(show ? 'eye-off' : 'eye'); pass.focus();
  });
  pass.addEventListener('keyup', e => { $('#capsWarn').hidden = !(e.getModifierState && e.getModifierState('CapsLock')); });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const u = $('#loginUser').value.trim(), p = pass.value;
    $('#loginError').hidden = true;
    if (!u || !p) return loginError('Enter your user ID and password.');
    const btn = $('#loginBtn'); btn.classList.add('loading'); btn.disabled = true;
    try {
      const r = await API.rpc('dw_login', { p_username: u, p_password: p, p_user_agent: navigator.userAgent });
      if (!r || r.error) throw new Error((r && r.error) || 'Login failed');
      API.token = r.token; user = r.user; forgetPrefs();
      API.saveSession({ token: r.token, user: r.user, userAt: Date.now() }, $('#loginRemember').checked);
      pass.value = '';
      if (goNext()) return;
      showHome();
      Toast.ok(`Welcome, ${r.user.full_name || r.user.username}`);
    } catch (err) { loginError(err.message); pass.select(); }
    finally { btn.classList.remove('loading'); btn.disabled = false; }
  });
}
/** After sign-in, return to the module the person was opening */
function goNext() {
  if (!NEXT) return false;
  const app = Apps.list.find(a => NEXT.startsWith(a.path));
  if (app && !Apps.canOpen(app.id, user)) { Toast.warn(`No access to the ${app.full}`, 'Ask an administrator for access.'); return false; }
  location.replace(ROOT + NEXT);
  return true;
}
async function logout() {
  try { if (API.token) await API.rpc('dw_logout', { p_token: API.token }); } catch (e) { /* ignore */ }
  API.clearSession(); API.token = null; user = null; company = undefined; forgetPrefs();
  showLogin();
}

/* ------------------------------ home ------------------------------ */
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
function art(kind, fallback) {
  if (kind === 'dw') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmA1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#14b8a6"/></linearGradient>
    <linearGradient id="hmA2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#e0e7ff" stop-opacity=".9"/></linearGradient></defs>
    <rect x="14" y="22" width="52" height="62" rx="10" fill="#c7d2fe"/><rect x="20" y="16" width="52" height="62" rx="10" fill="url(#hmA2)" stroke="#c7d2fe"/>
    <path d="M30 32h26M30 41h20M30 50h24" stroke="#a5b4fc" stroke-width="4" stroke-linecap="round"/>
    <path d="M62 44l18 7v12c0 11-7.6 19.6-18 23.5C51.6 82.6 44 74 44 63V51z" fill="url(#hmA1)"/>
    <path d="M53.5 63.5l6 6 11-12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (kind === 'cc') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmB1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10b981"/><stop offset="1" stop-color="#0d9488"/></linearGradient>
    <linearGradient id="hmB2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fcd34d"/><stop offset="1" stop-color="#f59e0b"/></linearGradient></defs>
    <rect x="10" y="30" width="60" height="36" rx="7" fill="#a7f3d0" transform="rotate(-8 40 48)"/>
    <rect x="14" y="34" width="60" height="36" rx="7" fill="url(#hmB1)"/>
    <circle cx="44" cy="52" r="9" fill="none" stroke="#d1fae5" stroke-width="4"/><path d="M22 44v16M66 44v16" stroke="#d1fae5" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="72" cy="74" rx="15" ry="5.5" fill="#d97706"/><rect x="57" y="66" width="30" height="8" fill="#d97706"/><ellipse cx="72" cy="66" rx="15" ry="5.5" fill="url(#hmB2)"/>
    <ellipse cx="72" cy="60" rx="15" ry="5.5" fill="#d97706"/><rect x="57" y="52" width="30" height="8" fill="#d97706"/><ellipse cx="72" cy="52" rx="15" ry="5.5" fill="url(#hmB2)"/></svg>`;
  if (kind === 'vc') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmC1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#6366f1"/></linearGradient>
    <linearGradient id="hmC2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e0f2fe"/><stop offset="1" stop-color="#bae6fd"/></linearGradient>
    <linearGradient id="hmC3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbbf24"/><stop offset="1" stop-color="#f97316"/></linearGradient></defs>
    <rect x="8" y="16" width="44" height="30" rx="7" fill="#c7d2fe" transform="rotate(-6 30 31)"/>
    <rect x="12" y="20" width="44" height="30" rx="7" fill="#fff" stroke="#c7d2fe"/>
    <path d="M20 29h18M20 36h26M20 43h14" stroke="#a5b4fc" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M20 70V60l7-13h36l8 13v10z" fill="url(#hmC1)"/>
    <path d="M30 50h30l5 9H25z" fill="url(#hmC2)"/>
    <rect x="16" y="66" width="62" height="12" rx="5" fill="url(#hmC1)"/>
    <circle cx="30" cy="79" r="7.5" fill="#1e293b"/><circle cx="30" cy="79" r="3" fill="#e2e8f0"/>
    <circle cx="66" cy="79" r="7.5" fill="#1e293b"/><circle cx="66" cy="79" r="3" fill="#e2e8f0"/>
    <rect x="42" y="69" width="12" height="5" rx="1.5" fill="#fff"/>
    <circle cx="74" cy="28" r="14" fill="url(#hmC3)"/><path d="M68 28.5l4.2 4.2 7.8-8.4" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (kind === 'ap') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmAP1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f766e"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs>
    <rect x="12" y="16" width="54" height="64" rx="11" fill="#ccfbf1"/><rect x="18" y="12" width="54" height="64" rx="11" fill="#fff" stroke="#99f6e4"/>
    <rect x="27" y="22" width="16" height="16" rx="3" fill="url(#hmAP1)"/><rect x="47" y="22" width="16" height="16" rx="3" fill="none" stroke="url(#hmAP1)" stroke-width="3"/>
    <rect x="27" y="42" width="16" height="16" rx="3" fill="none" stroke="url(#hmAP1)" stroke-width="3"/><rect x="51" y="46" width="8" height="8" fill="url(#hmAP1)"/>
    <circle cx="68" cy="66" r="17" fill="url(#hmAP1)"/><path d="M68 57v10l6 4" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (kind === 'users') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmD1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a855f7"/><stop offset="1" stop-color="#6366f1"/></linearGradient></defs>
    <rect x="12" y="18" width="56" height="62" rx="11" fill="#e9d5ff"/><rect x="18" y="12" width="56" height="62" rx="11" fill="#fff" stroke="#e9d5ff"/>
    <circle cx="38" cy="34" r="9" fill="url(#hmD1)"/><path d="M24 58c2-9 8-13 14-13s12 4 14 13" fill="url(#hmD1)"/>
    <circle cx="70" cy="66" r="16" fill="url(#hmD1)"/><path d="M63.5 66.5l4.5 4.5 8.5-9" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (kind === 'cu') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmE1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f97316"/><stop offset="1" stop-color="#ec4899"/></linearGradient>
    <linearGradient id="hmE2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fdba74"/><stop offset="1" stop-color="#f9a8d4"/></linearGradient>
    <linearGradient id="hmE3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ffedd5"/></linearGradient></defs>
    <rect x="10" y="20" width="62" height="46" rx="10" fill="#fed7aa" transform="rotate(-7 41 43)"/>
    <rect x="14" y="22" width="62" height="46" rx="10" fill="url(#hmE3)" stroke="#fed7aa"/>
    <circle cx="30" cy="40" r="7" fill="url(#hmE2)"/><path d="M19 58c1.6-7 6-10.5 11-10.5S39.4 51 41 58z" fill="url(#hmE2)"/>
    <path d="M48 38h20M48 46h14M48 54h17" stroke="#fdba74" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="58" cy="66" r="9" fill="#fb923c"/><path d="M44 88c2-9 7.5-13 14-13s12 4 14 13z" fill="#fb923c"/>
    <circle cx="74" cy="62" r="10" fill="url(#hmE1)"/><path d="M58 88c2.2-10.5 8.5-15 16-15s13.8 4.5 16 15z" fill="url(#hmE1)"/></svg>`;
  if (kind === 'rs') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmH1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14b8a6"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs>
    <rect x="12" y="20" width="60" height="58" rx="10" fill="#ccfbf1" transform="rotate(-5 42 49)"/>
    <rect x="16" y="18" width="60" height="58" rx="10" fill="#fff" stroke="#99f6e4"/>
    <rect x="16" y="18" width="60" height="16" rx="10" fill="url(#hmH1)"/><rect x="16" y="28" width="60" height="6" fill="url(#hmH1)"/>
    <path d="M30 12v12M62 12v12" stroke="#0f766e" stroke-width="5" stroke-linecap="round"/>
    <rect x="27" y="44" width="10" height="9" rx="2" fill="#99f6e4"/><rect x="42" y="44" width="10" height="9" rx="2" fill="#99f6e4"/><rect x="57" y="44" width="10" height="9" rx="2" fill="url(#hmH1)"/>
    <rect x="27" y="58" width="10" height="9" rx="2" fill="#99f6e4"/><rect x="42" y="58" width="10" height="9" rx="2" fill="#99f6e4"/>
    <circle cx="72" cy="72" r="13" fill="url(#hmH1)"/><path d="M66 72.5l4 4 8-8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  if (kind === 'ra') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmI1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#6366f1"/></linearGradient></defs>
    <rect x="14" y="16" width="50" height="64" rx="9" fill="#c7d2fe" transform="rotate(-6 39 48)"/>
    <rect x="20" y="12" width="50" height="64" rx="9" fill="#fff" stroke="#c7d2fe"/>
    <path d="M30 26h30M30 35h24M30 44h28M30 53h18" stroke="#a5b4fc" stroke-width="4" stroke-linecap="round"/>
    <path d="M30 66c4-5 7 3 11-2s6 2 9-1" fill="none" stroke="#6366f1" stroke-width="3" stroke-linecap="round"/>
    <circle cx="70" cy="64" r="11" fill="none" stroke="url(#hmI1)" stroke-width="6"/><path d="M78 72l10 10M83 77l-4 4" stroke="url(#hmI1)" stroke-width="6" stroke-linecap="round"/></svg>`;
  if (kind === 'tf') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmF1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ef4444"/><stop offset="1" stop-color="#f97316"/></linearGradient>
    <linearGradient id="hmF2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fee2e2"/></linearGradient></defs>
    <rect x="12" y="20" width="50" height="62" rx="9" fill="#fecaca" transform="rotate(-6 37 51)"/>
    <rect x="18" y="16" width="50" height="62" rx="9" fill="url(#hmF2)" stroke="#fecaca"/>
    <path d="M28 30h30M28 39h22M28 48h26M28 57h16" stroke="#fca5a5" stroke-width="4" stroke-linecap="round"/>
    <path d="M70 42l18 31H52z" fill="url(#hmF1)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>
    <path d="M70 53v8M70 66.5v.5" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/></svg>`;
  if (kind === 'sl') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmG1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs>
    <rect x="10" y="18" width="76" height="12" rx="4" fill="url(#hmG1)"/>
    <rect x="16" y="30" width="7" height="50" rx="2" fill="#c4b5fd"/><rect x="73" y="30" width="7" height="50" rx="2" fill="#c4b5fd"/>
    <path d="M30 80l8-36h20l8 36" fill="#e0e7ff"/><path d="M48 50v6M48 62v6M48 74v6" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    <circle cx="48" cy="24" r="3" fill="#fff"/><circle cx="34" cy="24" r="3" fill="#fff" opacity=".7"/><circle cx="62" cy="24" r="3" fill="#fff" opacity=".7"/></svg>`;
  if (kind === 'tb') return `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true">
    <defs><linearGradient id="hmTb1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#f43f5e"/></linearGradient>
    <linearGradient id="hmTb2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#f5f3ff"/></linearGradient></defs>
    <path d="M36 30v-7a5 5 0 015-5h14a5 5 0 015 5v7" fill="none" stroke="#a78bfa" stroke-width="5" stroke-linecap="round"/>
    <rect x="12" y="30" width="72" height="50" rx="11" fill="url(#hmTb1)"/>
    <rect x="12" y="30" width="72" height="20" rx="11" fill="#fff" opacity=".16"/>
    <rect x="38" y="44" width="20" height="12" rx="4" fill="url(#hmTb2)"/><path d="M12 50h26M58 50h26" stroke="#fff" stroke-opacity=".55" stroke-width="2.5"/>
    <path d="M70 12l6 6-16 16-7 1 1-7z" fill="#fde68a" stroke="#f59e0b" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="24" cy="66" r="3" fill="#fff" opacity=".8"/><circle cx="72" cy="66" r="3" fill="#fff" opacity=".8"/></svg>`;
  return `<span class="hm-generic">${icon(fallback || 'grid')}</span>`;
}

function avatarHtml(u) { return u.avatar ? `<img src="${U.esc(u.avatar)}" alt="">` : `<span>${U.esc(U.initials(u.full_name || u.username))}</span>`; }
/** Top-right account menu: my account, password, theme, Users & Access (admins), sign out */
function bindUserMenu(toggleTheme) {
  const box = $('#hmUm'), btn = $('#hmUserBtn'), menu = box.querySelector('.hm-um-menu');
  const items = () => $$('[role="menuitem"]', menu);
  const close = () => { if (menu.hidden) return; menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); box.classList.remove('open'); };
  const open = () => { menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); box.classList.add('open'); };
  btn.addEventListener('click', e => { e.stopPropagation(); if (menu.hidden) { open(); items()[0].focus(); } else close(); });
  btn.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); items()[0].focus(); } });
  menu.addEventListener('keydown', e => {
    const list = items(), i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    if (e.key === 'Escape') { e.preventDefault(); close(); btn.focus(); }
    if (e.key === 'Tab') close();
  });
  menu.addEventListener('click', async e => {
    const b = e.target.closest('[data-um]'); if (!b) return;
    if (b.dataset.um === 'theme') { toggleTheme(); return; }
    if (b.dataset.um === 'logout') { close(); if (await Modal.confirm('Sign out?', 'You will need your user ID and password to sign in again.', 'Sign out')) logout(); }
  });
  document.addEventListener('click', e => { if (!box.contains(e.target)) close(); });
}

function showHome() {
  const u = user || {};
  $('#login').hidden = true;
  const el = $('#home'); el.hidden = false;
  const first = String(u.full_name || u.username || '').trim().split(/\s+/)[0] || 'there';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const apps = Apps.forUser(u);
  const g = company || {};
  const contact = [g.trn ? `TRN: ${g.trn}` : '', g.phone, g.email].filter(Boolean).join(' · ');
  el.innerHTML = `
    <div class="hm-orbs" aria-hidden="true"><i class="o1"></i><i class="o2"></i><i class="o3"></i><i class="o4"></i><i class="o5"></i><i class="o6"></i></div>
    <header class="hm-top">
      <div class="hm-org">
        ${Brand.tile('hm-logo')}
        <div><b>${U.esc(g.name || 'Premium Car Rentals')}</b>${contact ? `<small class="hm-contact">${U.esc(contact)}</small>` : ''}${g.address ? `<small>${U.esc(g.address)}</small>` : ''}</div>
      </div>
      <div class="hm-actions">
        <div class="hm-nf" id="hmNf"><button type="button" class="hm-round hm-bell" id="hmBell" title="Notifications" aria-haspopup="dialog" aria-expanded="false">${icon('bell')}<i class="hm-badge" id="hmBadge" hidden></i></button>
          <div class="hm-nf-pop" id="hmNfPop" role="dialog" aria-label="Notifications" hidden></div></div>
        <button class="hm-round" id="hmStyleBtn" title="Home style — layout, icon size, spacing, text" data-hm-style>${icon('gear')}</button>
        <button class="hm-round" id="hmTheme" title="Toggle dark mode">${icon(Theme.get() === 'dark' ? 'sun' : 'moon')}</button>
        <div class="hm-um" id="hmUm">
          <button type="button" class="hm-user" id="hmUserBtn" aria-haspopup="menu" aria-expanded="false" title="@${U.esc(u.username || '')} · account menu">
            ${avatarHtml(u)}
            <div><b>${U.esc(u.full_name || u.username || '')}</b><small>${U.esc(Perms.isAdmin(u) ? 'Administrator' : (u.job_title || 'User'))}</small></div>
            <svg viewBox="0 0 24 24" class="hm-um-caret" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <div class="hm-um-menu" role="menu" hidden>
            <div class="hm-um-head">${avatarHtml(u)}<div><b>${U.esc(u.full_name || u.username || '')}</b><small>@${U.esc(u.username || '')}${u.email ? ' · ' + U.esc(u.email) : ''}</small></div></div>
            <a role="menuitem" href="${ROOT}users/#/me">${icon('user')}<span>My account<small>Profile, photo and what I can do</small></span></a>
            <a role="menuitem" href="${ROOT}users/#/password">${icon('key')}<span>Password &amp; sign-ins<small>Change password, sign out other devices</small></span></a>
            <button type="button" role="menuitem" data-hm-style>${icon('gear')}<span>Home style<small>Layout, icon size, spacing and text — just for you</small></span></button>
            <button type="button" role="menuitem" data-um="theme">${icon(Theme.get() === 'dark' ? 'sun' : 'moon')}<span>${Theme.get() === 'dark' ? 'Light mode' : 'Dark mode'}<small>Switch the colour theme</small></span></button>
            ${Apps.canOpen('users', u) ? `<div class="hm-um-sep">Administration</div>
            <a role="menuitem" href="${ROOT}users/#/users">${icon('users')}<span>Users &amp; Access<small>Create users and set their access</small></span></a>
            <a role="menuitem" href="${ROOT}users/#/matrix">${icon('grid')}<span>Access overview<small>Every user × every area</small></span></a>
            <a role="menuitem" href="${ROOT}users/#/activity">${icon('history')}<span>Sign-in activity<small>Sign-ins and access changes</small></span></a>` : ''}
            <div class="hm-um-sep"></div>
            <a role="menuitem" href="${ROOT}users/#/guide">${icon('info')}<span>Help: how access works</span></a>
            <button type="button" role="menuitem" class="danger" data-um="logout">${icon('logout')}<span>Sign out</span></button>
          </div>
        </div>
      </div>
    </header>
    <main class="hm-main">
      <div class="hm-hello">
        <div class="hm-greet">
          <div class="hm-chip"><span class="hm-chip-logo"><img src="${Brand.prsMark}" alt="PRS"></span><b>${U.esc(today)}</b></div>
          <h1>${greeting()}, ${U.esc(first)}</h1>
          <p>Open any area of <b>PRS</b> · Premium Rental Solution from your personalised workspace.</p>
        </div>
        <div class="hm-search-w"><label class="hm-search">${icon('search')}<input id="hmSearch" type="search" placeholder="Search everything… customer, contract, plate, invoice, receipt, ticket" autocomplete="off"><kbd>Ctrl K</kbd></label>
          <div class="hm-cu-res" id="hmCuRes" hidden></div></div>
      </div>
      <div class="hm-grid" id="hmGrid" data-sort="home.order">
        ${ordered(apps.filter(a => !a.system), 'home.order', a => a.id).map(a => `<a class="hm-app" href="${Apps.href(a)}" data-app="${a.id}" data-id="${a.id}" data-keys="${U.esc(a.keys)}">
            <span class="hm-icon hm-${a.art}">${art(a.art, a.icon)}</span>
            <b>${U.esc(a.full)}</b><small>${U.esc(a.desc)}</small>
            <span class="hm-open">Open ${icon('arrow-right')}</span>
            <span class="hm-kebab" role="button" tabindex="0" aria-label="Options for ${U.esc(a.full)}" title="Options">${icon('more')}</span>
          </a>`).join('') || `<div class="hm-empty">${icon('lock')}<b>No modules yet</b><small>Ask an administrator to give your user access.</small></div>`}
      </div>
      <p class="hm-help" id="hmHelp">${icon('info')}Hold an icon to move it · <b>⋮</b> on an icon to hide it · ${icon('gear')} <a href="#" data-hm-style>Home style</a> to change the look</p>
    </main>
    <footer class="hm-foot">${icon('lock')}Signed in as <b>${U.esc(u.username || '')}</b> · one sign-in for every module · <span class="hm-prs"><img class="hm-foot-prs" src="${Brand.prsMark}" alt="PRS"> Premium Rental Solution ${PCR.VERSION}</span> · <kbd>Ctrl</kbd>+click a module to open it in a new tab</footer>
    <div class="hm-arrange" id="hmArrange" hidden role="status">${icon('grid')}<span><b>Arranging your home page</b><small>Drag the icons to their new places — only you see this order</small></span>
        <button type="button" class="btn btn-sm" id="hmReset">${icon('refresh')}Default order</button><button type="button" class="btn btn-sm btn-primary" id="hmDone">${icon('check')}Done</button></div>`;
  const themeBtn = () => { Theme.toggle(); $('#hmTheme').innerHTML = icon(Theme.get() === 'dark' ? 'sun' : 'moon'); const t = $('#hmUm [data-um="theme"]'); if (t) t.innerHTML = `${icon(Theme.get() === 'dark' ? 'sun' : 'moon')}<span>${Theme.get() === 'dark' ? 'Light mode' : 'Dark mode'}<small>Switch the colour theme</small></span>`; };
  $('#hmTheme').addEventListener('click', themeBtn);
  bindUserMenu(themeBtn);
  const s = $('#hmSearch');
  if (showHome.typed) { s.value = showHome.typed; }   // the page is drawn again (company name loaded): keep what was typed
  s.addEventListener('input', () => { showHome.typed = s.value;
    const q = s.value.trim().toLowerCase();
    $('#hmGrid').classList.toggle('searching', !!q);   // while searching, hidden cards can be found too
    $$('#hmGrid .hm-app').forEach(a => { a.hidden = !!q && !a.dataset.keys.includes(q) && !a.textContent.toLowerCase().includes(q); });
  });
  s.addEventListener('keydown', e => {
    const box = $('#hmCuRes'), its = box.hidden ? [] : $$('.hm-cu-i', box), cur = its.findIndex(x => x.classList.contains('active'));
    if (e.key === 'Escape') { box.hidden = true; return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && its.length) { e.preventDefault(); const n = e.key === 'ArrowDown' ? (cur + 1) % its.length : (cur - 1 + its.length) % its.length;
      its.forEach((x, i) => x.classList.toggle('active', i === n)); its[n].scrollIntoView({ block: 'nearest' }); return; }
    if (e.key === 'Enter') { const a = its[cur] || its[0] || $$('#hmGrid .hm-app').find(x => !x.hidden && getComputedStyle(x).display !== 'none'); if (a) { e.preventDefault(); a.click(); } }
  });
  bindGlobalSearch(s);
  bindNotifications();
  if (s.value) { const f = document.activeElement === document.body; s.dispatchEvent(new Event('input')); if (f) s.focus(); }
  bindArrange();
  bindStyle();
  applyStyle(homeStyle());
  if (!Prefs.map && API.token) {   // the saved order arrives → put the icons in place (hidden meanwhile: no jumping icons)
    const grids = $$('#home [data-sort]'); grids.forEach(g => g.classList.add('hm-wait'));
    const show = () => grids.forEach(g => g.classList.remove('hm-wait')), safety = setTimeout(show, 800);
    Prefs.load().then(() => { if (!$('#home').hidden) { applyOrder(); applyStyle(homeStyle()); } }).finally(() => { clearTimeout(safety); show(); });
  }
  document.title = 'Home · PRS · Premium Rental Solution';
  prefetch(apps);
  loadCompany();
}
/* ------------------- v95/v96: arranging the icons · Home style ------------------- */
// Settings of the signed-in user only (dw.user_prefs): a new sign-in never sees the previous user's
function forgetPrefs() { Object.values(Prefs.timers || {}).forEach(clearTimeout); Prefs.timers = {}; Prefs.map = null; Prefs.pending = null; }
/** list in this user's saved order; anything new (a module or tool added later) keeps its place after them */
function ordered(list, key, idOf) {
  const saved = Prefs.get(key);
  if (!Array.isArray(saved) || !saved.length) return list;
  const pos = new Map(saved.map((id, i) => [String(id), i]));
  return list.map((x, i) => ({ x, i, p: pos.has(String(idOf(x))) ? pos.get(String(idOf(x))) : saved.length + i })).sort((a, b) => a.p - b.p || a.i - b.i).map(o => o.x);
}
/** re-order the tiles already on screen (the saved order loaded after the page was drawn) */
function applyOrder() {
  $$('#home [data-sort]').forEach(grid => {
    const tiles = $$(':scope > .hm-app', grid);
    ordered(tiles, grid.dataset.sort, t => t.dataset.id).forEach(t => grid.appendChild(t));
  });
}
/* Home style (v96): layout, icon size, spacing, icon background, hover, text, greeting, help line, hidden cards.
   Saved per user in dw.user_prefs (key home.style); a change shows at once. */
const STYLE_DEF = { layout: 'icons', size: 100, spacing: 100, cols: 5, bg: 'none', hover: 'zoom', titles: 'regular', text: 'medium', desc: true, greet: true, help: true, hidden: [] };
function homeStyle() {
  const v = Prefs.get('home.style');
  const st = Object.assign({}, STYLE_DEF, v && typeof v === 'object' ? v : {});
  if (!Array.isArray(st.hidden)) st.hidden = [];
  return st;
}
function applyStyle(st) {
  const m = $('#home .hm-main'); if (!m) return;
  Object.assign(m.dataset, { layout: st.layout, bg: st.bg, hover: st.hover, titles: st.titles, text: st.text });
  m.style.setProperty('--hm-size', String(Math.min(150, Math.max(60, +st.size || 100)) / 100));
  m.style.setProperty('--hm-gap', String(Math.min(200, Math.max(40, +st.spacing || 100)) / 100));
  m.style.setProperty('--hm-cols-pref', String(Math.min(7, Math.max(3, +st.cols || 5))));
  m.classList.toggle('no-desc', !st.desc); m.classList.toggle('no-greet', !st.greet);
  const h = $('#hmHelp'); if (h) h.hidden = !st.help;
  $$('#hmGrid > .hm-app').forEach(t => t.classList.toggle('hm-hidden', st.hidden.includes(t.dataset.id)));
  const g = $('#hmGrid'), visible = $$('#hmGrid > .hm-app').filter(t => !t.classList.contains('hm-hidden')).length;
  let e = $('#hmAllHidden');
  if (g && !visible && $$('#hmGrid > .hm-app').length) {
    if (!e) { e = document.createElement('div'); e.id = 'hmAllHidden'; e.className = 'hm-allhidden'; e.innerHTML = `${icon('eye-off')}<b>All icons are hidden</b><small>Open <a href="#" data-hm-style>Home style</a> → Hidden cards to show them again.</small>`; g.after(e); }
  } else if (e) e.remove();
}
let styleTimer = null;
function saveStyle(st, now) {
  if (!Prefs.map) Prefs.map = {};
  Prefs.map['home.style'] = st;
  clearTimeout(styleTimer);
  const go = () => API.call('dw_pref_set', { p_key: 'home.style', p_value: st }).catch(e => Toast.err('Home style not saved', e.message));
  if (now) return go();
  styleTimer = setTimeout(go, 450);
}
function setStyle(patch, now) { const st = Object.assign(homeStyle(), patch); applyStyle(st); saveStyle(st, now); return st; }
const LAYOUT_ART = {
  icons: '<svg viewBox="0 0 40 28"><g fill="currentColor"><rect x="4" y="3" width="8" height="8" rx="2"/><rect x="16" y="3" width="8" height="8" rx="2"/><rect x="28" y="3" width="8" height="8" rx="2"/><rect x="4" y="16" width="8" height="8" rx="2"/><rect x="16" y="16" width="8" height="8" rx="2"/><rect x="28" y="16" width="8" height="8" rx="2"/></g></svg>',
  cards: '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="2" width="15" height="11" rx="3"/><rect x="22" y="2" width="15" height="11" rx="3"/><rect x="3" y="16" width="15" height="11" rx="3"/><rect x="22" y="16" width="15" height="11" rx="3"/><circle cx="10.5" cy="7.5" r="2" fill="currentColor"/><circle cx="29.5" cy="7.5" r="2" fill="currentColor"/><circle cx="10.5" cy="21.5" r="2" fill="currentColor"/><circle cx="29.5" cy="21.5" r="2" fill="currentColor"/></svg>',
  list: '<svg viewBox="0 0 40 28"><g fill="currentColor"><rect x="4" y="3" width="5" height="5" rx="1.5"/><rect x="12" y="4" width="24" height="3" rx="1.5"/><rect x="4" y="12" width="5" height="5" rx="1.5"/><rect x="12" y="13" width="24" height="3" rx="1.5"/><rect x="4" y="21" width="5" height="5" rx="1.5"/><rect x="12" y="22" width="24" height="3" rx="1.5"/></g></svg>',
  compact: '<svg viewBox="0 0 40 28"><g fill="currentColor">' + [0, 1, 2].map(r => [0, 1, 2, 3, 4, 5].map(c => `<rect x="${3 + c * 6}" y="${4 + r * 7}" width="4" height="4" rx="1"/>`).join('')).join('') + '</g></svg>'
};
function openStyle() {
  if ($('#hmStyle')) return;
  const apps = Apps.forUser(user || {}).filter(a => !a.system);
  const seg = (key, opts, st) => `<div class="hs-seg" data-k="${key}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(st[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const sw = (key, st) => `<label class="hs-switch"><input type="checkbox" data-sw="${key}" ${st[key] ? 'checked' : ''}><i></i></label>`;
  const draw = () => {
    const st = homeStyle();
    const hid = apps.filter(a => st.hidden.includes(a.id));
    p.querySelector('.hs-body').innerHTML = `
      <div class="hs-layouts">${['icons', 'cards', 'list', 'compact'].map(l => `<button type="button" data-layout="${l}" class="${st.layout === l ? 'on' : ''}">${LAYOUT_ART[l]}<span>${l[0].toUpperCase() + l.slice(1)}</span></button>`).join('')}</div>
      <h4>Icons</h4>
      <div class="hs-row"><span>Icons per row</span>${seg('cols', [[4, '4'], [5, '5'], [6, '6'], [7, '7']], st)}</div>
      <div class="hs-range"><div><span>Icon size</span><b data-out="size">${st.size}%</b></div><div class="hs-slide"><button type="button" data-step="size:-10" aria-label="Smaller">−</button><input type="range" min="60" max="150" step="5" value="${st.size}" data-r="size"><button type="button" data-step="size:10" aria-label="Bigger">+</button></div></div>
      <div class="hs-range"><div><span>Spacing</span><b data-out="spacing">${st.spacing}%</b></div><div class="hs-slide"><button type="button" data-step="spacing:-10" aria-label="Closer">−</button><input type="range" min="40" max="200" step="10" value="${st.spacing}" data-r="spacing"><button type="button" data-step="spacing:10" aria-label="Wider">+</button></div></div>
      <div class="hs-row"><span>Icon background</span>${seg('bg', [['none', 'None'], ['circle', 'Circle'], ['square', 'Square']], st)}</div>
      <div class="hs-row"><span>Hover effect</span>${seg('hover', [['zoom', 'Zoom'], ['lift', 'Lift'], ['none', 'None']], st)}</div>
      <h4>Text</h4>
      <div class="hs-row"><span>Titles</span>${seg('titles', [['regular', 'Regular'], ['bold', 'Bold']], st)}</div>
      <div class="hs-row"><span>Text size</span>${seg('text', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], st)}</div>
      <div class="hs-row"><span>Descriptions<small>Short text under each title</small></span>${sw('desc', st)}</div>
      <div class="hs-row"><span>Greeting and date<small>“${greeting()}” heading at the top</small></span>${sw('greet', st)}</div>
      <div class="hs-row"><span>Help line<small>“Hold an icon to move it” under the icons</small></span>${sw('help', st)}</div>
      <h4>Hidden cards</h4>
      ${hid.length ? `<div class="hs-hidden">${hid.map(a => `<div><span class="hs-hi" style="--c1:${a.color};--c2:${a.color2 || a.color}">${icon(a.icon)}</span><b>${U.esc(a.full)}</b><button type="button" class="btn btn-sm" data-unhide="${a.id}">${icon('eye')}Show</button></div>`).join('')}</div>`
        : `<p class="hs-note">No hidden cards. Use an icon's <b>⋮</b> menu › Hide from Home.</p>`}`;
  };
  const p = document.createElement('div');
  p.id = 'hmStyle'; p.className = 'hs-wrap';
  p.innerHTML = `<div class="hs-back" data-hs-close></div><aside class="hs-panel" role="dialog" aria-modal="true" aria-labelledby="hsTitle">
      <div class="hs-head"><div><h3 id="hsTitle">Home Style</h3><small>Changes show at once and are saved to your account.</small></div><button type="button" class="icon-btn ghost" data-hs-close aria-label="Close">${icon('x')}</button></div>
      <div class="hs-body"></div>
      <div class="hs-foot"><button type="button" class="btn" id="hsReset">${icon('refresh')}Reset to default</button><button type="button" class="btn btn-primary" data-hs-close>Done</button></div>
    </aside>`;
  document.body.appendChild(p);
  draw();
  requestAnimationFrame(() => p.classList.add('open'));
  const close = () => { saveStyle(homeStyle(), true); p.classList.remove('open'); document.removeEventListener('keydown', esc); setTimeout(() => p.remove(), 220); const b = $('#hmStyleBtn'); if (b) b.focus(); };
  const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc);
  p.addEventListener('click', e => {
    if (e.target.closest('[data-hs-close]')) return close();
    const L = e.target.closest('[data-layout]'); if (L) { setStyle({ layout: L.dataset.layout }); return draw(); }
    const sg = e.target.closest('.hs-seg button'); if (sg) { const k = sg.parentElement.dataset.k; setStyle({ [k]: k === 'cols' ? +sg.dataset.v : sg.dataset.v }); return draw(); }
    const step = e.target.closest('[data-step]'); if (step) { const [k, d] = step.dataset.step.split(':'); const r = p.querySelector(`[data-r="${k}"]`); const v = Math.min(+r.max, Math.max(+r.min, +r.value + +d)); setStyle({ [k]: v }); r.value = v; p.querySelector(`[data-out="${k}"]`).textContent = v + '%'; return; }
    const un = e.target.closest('[data-unhide]'); if (un) { setStyle({ hidden: homeStyle().hidden.filter(x => x !== un.dataset.unhide) }); return draw(); }
  });
  p.addEventListener('input', e => {
    const r = e.target.closest('[data-r]'); if (r) { setStyle({ [r.dataset.r]: +r.value }); p.querySelector(`[data-out="${r.dataset.r}"]`).textContent = r.value + '%'; }
  });
  p.addEventListener('change', e => { const w = e.target.closest('[data-sw]'); if (w) setStyle({ [w.dataset.sw]: w.checked }); });
  p.querySelector('#hsReset').addEventListener('click', () => { setStyle(Object.assign({}, STYLE_DEF, { hidden: [] }), true); draw(); Toast.ok('Home style reset', 'The default look is back (your icon order is kept).'); });
  setTimeout(() => { const f = p.querySelector('.hs-layouts .on'); if (f) f.focus(); }, 80);
}
function tileMenu(tile, anchor) {
  closeTileMenu();
  const id = tile.dataset.id, a = Apps.list.find(x => x.id === id); if (!a) return;
  const m = document.createElement('div'); m.className = 'hm-tmenu'; m.id = 'hmTmenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<a role="menuitem" href="${Apps.href(a)}" target="_blank" rel="noopener">${icon('external')}Open in a new tab</a>
    <button type="button" role="menuitem" data-tm="hide">${icon('eye-off')}Hide from Home</button>
    <button type="button" role="menuitem" data-tm="arrange">${icon('grid')}Arrange icons</button>
    <button type="button" role="menuitem" data-tm="style">${icon('gear')}Home style…</button>`;
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  m.style.top = (r.bottom + h + 8 > window.innerHeight ? r.top - h - 4 : r.bottom + 4) + 'px';
  m.addEventListener('click', e => {
    const b = e.target.closest('[data-tm]'); if (!b && !e.target.closest('a')) return;
    if (b) {
      if (b.dataset.tm === 'hide') { setStyle({ hidden: [...new Set([...homeStyle().hidden, id])] }, true); Toast.ok(`${a.full} hidden`, 'Show it again from Home style › Hidden cards. Search still finds it.'); }
      if (b.dataset.tm === 'arrange') { const main = $('#home .hm-main'); main.classList.add('arranging'); $('#hmArrange').hidden = false; }
      if (b.dataset.tm === 'style') openStyle();
    }
    closeTileMenu();
  });
  setTimeout(() => { const f = m.querySelector('[role=menuitem]'); if (f) f.focus(); }, 30);
}
function closeTileMenu() { const m = $('#hmTmenu'); if (m) m.remove(); }
function bindStyle() {
  const home = $('#home'); if (home._style) return; home._style = true;
  home.addEventListener('click', e => {
    const st = e.target.closest('[data-hm-style]');
    if (st) { e.preventDefault(); const um = $('#hmUm .hm-um-menu'); if (um && !um.hidden) $('#hmUserBtn').click(); openStyle(); return; }
    const k = e.target.closest('.hm-kebab');
    if (k) { e.preventDefault(); e.stopPropagation(); if ($('#hmTmenu')) return closeTileMenu(); tileMenu(k.closest('.hm-app'), k); }
  }, true);
  home.addEventListener('keydown', e => { const k = e.target.closest('.hm-kebab'); if (k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); tileMenu(k.closest('.hm-app'), k); } });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#hmTmenu') && !e.target.closest('.hm-kebab')) closeTileMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeTileMenu(); });
}
// Long press (≈0.45 s) on any icon → arranging: the icons wiggle and can be dragged to a new place (mouse or touch).
// The order is saved per user in the database right away; "Default order" forgets it. Esc / Done / a click outside ends it.
function bindArrange() {
  const main = $('#home .hm-main'); if (!main || main._arr) return; main._arr = true;
  const bar = $('#hmArrange');
  const HOLD = 450, SLOP = 8;
  let press = null, drag = null, swallowClick = false;
  const arranging = () => main.classList.contains('arranging');
  const start = () => { if (arranging()) return; main.classList.add('arranging'); bar.hidden = false; if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* not supported */ } };
  const stop = () => { if (!arranging()) return; main.classList.remove('arranging'); bar.hidden = true; };
  const save = grid => {
    const key = grid.dataset.sort, ids = $$(':scope > .hm-app', grid).map(t => t.dataset.id);
    if (!Prefs.map) Prefs.map = {};
    Prefs.map[key] = ids;
    clearTimeout((Prefs.timers || {})[key]);
    API.call('dw_pref_set', { p_key: key, p_value: ids }).catch(e => Toast.err('Your icon order was not saved', e.message));
  };
  const flip = (grid, fn) => {   // smooth move of the other icons
    const tiles = $$(':scope > .hm-app', grid), before = new Map(tiles.map(t => [t, t.getBoundingClientRect()]));
    fn();
    tiles.forEach(t => {
      if (drag && t === drag.tile) return;
      const a = before.get(t), b = t.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) return;
      t.style.transition = 'none'; t.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(() => { t.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; t.style.transform = ''; });
    });
  };
  const begin = (tile, x, y) => {
    start();
    const r = tile.getBoundingClientRect();
    const ghost = tile.cloneNode(true); ghost.classList.add('hm-ghost'); ghost.removeAttribute('id');
    Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' });
    document.body.appendChild(ghost);
    tile.classList.add('hm-ph');
    drag = { tile, ghost, grid: tile.parentElement, dx: x - r.left, dy: y - r.top, x, y, moved: false, sc: scroller() };
    drag.raf = requestAnimationFrame(autoScroll);
  };
  // near the top / bottom edge the page scrolls by itself, so an icon can be taken to a place off the screen (phones)
  const scroller = () => { for (let e = main; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight) return e; } return document.scrollingElement; };
  const autoScroll = () => {
    if (!drag) return;
    const edge = 70, h = window.innerHeight, y = drag.y, sc = drag.sc;
    const v = y < edge ? -Math.ceil((edge - y) / 5) : y > h - edge ? Math.ceil((y - (h - edge)) / 5) : 0;
    if (v) { const before = sc.scrollTop; sc.scrollTop += v; if (sc.scrollTop !== before) move(drag.x, drag.y); }
    drag.raf = requestAnimationFrame(autoScroll);
  };
  const move = (x, y) => {
    if (!drag) return;
    drag.x = x; drag.y = y;
    drag.ghost.style.left = (x - drag.dx) + 'px'; drag.ghost.style.top = (y - drag.dy) + 'px';
    // every layer under the finger (a toast or the arranging bar may lie on top of the icons)
    const over = (document.elementsFromPoint(x, y) || []).map(e => e.closest && e.closest('.hm-app')).find(e => e && e.parentElement === drag.grid && !e.classList.contains('hm-ghost'));
    if (!over || over === drag.tile) return;
    const list = $$(':scope > .hm-app', drag.grid), from = list.indexOf(drag.tile), to = list.indexOf(over);
    flip(drag.grid, () => drag.grid.insertBefore(drag.tile, from < to ? over.nextSibling : over));
    drag.moved = true;
  };
  const end = () => {
    if (!drag) return;
    const d = drag; drag = null; cancelAnimationFrame(d.raf);
    const r = d.tile.getBoundingClientRect();
    d.ghost.style.transition = 'left .18s ease, top .18s ease, transform .18s ease'; d.ghost.style.left = r.left + 'px'; d.ghost.style.top = r.top + 'px'; d.ghost.style.transform = 'none';
    setTimeout(() => { d.ghost.remove(); d.tile.classList.remove('hm-ph'); }, 190);
    if (d.moved) save(d.grid);
  };
  const cancelPress = () => { if (press) { clearTimeout(press.t); press = null; } };
  main.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const tile = e.target.closest('[data-sort] > .hm-app'); if (!tile || e.target.closest('.hm-kebab')) return;
    if (arranging()) { e.preventDefault(); swallowClick = true; begin(tile, e.clientX, e.clientY); try { tile.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } return; }
    cancelPress();
    press = { tile, x: e.clientX, y: e.clientY, id: e.pointerId,
      t: setTimeout(() => { if (!press) return; const p = press; press = null; swallowClick = true; begin(p.tile, p.x, p.y); try { p.tile.setPointerCapture(p.id); } catch (x) { /* ok */ } }, HOLD) };
  });
  document.addEventListener('pointermove', e => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) cancelPress();
    if (drag) { e.preventDefault(); move(e.clientX, e.clientY); }
  }, { passive: false });
  // touch: once dragging, the page must not scroll under the finger
  document.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  const up = () => { cancelPress(); end(); };
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', () => { cancelPress(); end(); });
  // the click that ends a long press / drag must not open the module
  main.addEventListener('click', e => {
    const tile = e.target.closest('[data-sort] > .hm-app');
    if (swallowClick || (tile && arranging())) { e.preventDefault(); e.stopImmediatePropagation(); swallowClick = false; }
  }, true);
  main.addEventListener('contextmenu', e => { if (e.target.closest('[data-sort] > .hm-app') && (press || drag || arranging())) e.preventDefault(); });
  main.addEventListener('dragstart', e => { if (press || drag || arranging()) e.preventDefault(); });
  // keyboard: in arranging mode, Alt/Ctrl + arrows move the focused icon
  main.addEventListener('keydown', e => {
    if (!arranging()) return;
    const tile = e.target.closest('[data-sort] > .hm-app'); if (!tile) return;
    const k = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (k && (e.altKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault(); const g = tile.parentElement, list = $$(':scope > .hm-app', g), i = list.indexOf(tile), j = i + k;
      if (j < 0 || j >= list.length) return;
      flip(g, () => g.insertBefore(tile, k > 0 ? list[j].nextSibling : list[j])); tile.focus(); save(g);
    }
  });
  $('#hmDone').addEventListener('click', stop);
  $('#hmReset').addEventListener('click', () => {
    $$('#home [data-sort]').forEach(g => {
      const key = g.dataset.sort;
      if (Prefs.map) delete Prefs.map[key];
      API.call('dw_pref_set', { p_key: key, p_value: null }).catch(e => Toast.err('Could not reset the order', e.message));
    });
    const defIds = { 'home.order': Apps.forUser(user || {}).filter(a => !a.system).map(a => a.id) };
    $$('#home [data-sort]').forEach(g => flip(g, () => (defIds[g.dataset.sort] || []).forEach(id => { const t = g.querySelector(`:scope > [data-id="${id}"]`); if (t) g.appendChild(t); })));
    Toast.ok('Default order restored');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && arranging() && !drag && $('#modalWrap').hidden !== false) stop(); });
  document.addEventListener('pointerdown', e => { if (arranging() && !e.target.closest('.hm-app') && !e.target.closest('#hmArrange')) stop(); });
}
/* ------------------- v103: one search for the whole of PRS ------------------- */
// customers, companies, rentals, reservations, invoices, receipts, vehicles, deposit refunds, fines, Salik, staff —
// only what the user may open; each result goes to the exact place. Modules (the icons) are listed first.
const tidy = t => String(t || '').replace(/(\s·\s*){2,}/g, ' · ').replace(/^\s*·\s*|\s*·\s*$/g, '').trim();   // no empty parts
const SR_TONE = { user: 'orange', building: 'violet', key: 'sky', calendar: 'teal', receipt: 'indigo', coins: 'green', car: 'sky', alert: 'rose', tag: 'violet', people: 'teal' };
function bindGlobalSearch(s) {
  const box = $('#hmCuRes'); let seq = 0, useDw = true;
  const item = (it) => `<a class="hm-cu-i hm-sr-i" href="${ROOT}${U.esc(it.url)}"><span class="hm-sr-ic t-${SR_TONE[it.icon] || 'slate'}">${icon(it.icon || 'search')}</span><span><b>${U.esc(tidy(it.title))}</b><small>${U.esc(tidy(it.sub))}</small></span>${icon('arrow-right', 'hm-sr-go')}</a>`;
  const run = U.debounce(async () => {
    const q = s.value.trim(), my = ++seq;
    if (q.length < 2) { box.hidden = true; return; }
    if (box.hidden || !box.querySelector('.hm-sr-skel')) { box.innerHTML = `<div class="hm-sr-skel">${'<div class="hm-sr-sk"><i></i><span><b></b><small></small></span></div>'.repeat(4)}</div>`; box.hidden = false; }
    let groups = [];
    try {
      if (useDw) groups = await API.call('dw_search', { p_q: q });
    } catch (e) { if (/could not find|does not exist|schema cache/i.test(e.message)) useDw = false; else groups = []; }
    if (!useDw && Apps.canOpen('cu', user)) {   // the database is not updated yet: customers only (as before)
      try { const r = await API.call('cu_search', { p_q: q, p_limit: 8 });
        groups = [{ group: 'Customers', items: (r.customers || []).map(c => ({ title: c.name, sub: [c.mobile ? '+' + c.mobile : '', c.email].filter(Boolean).join(' · '), url: 'customers/#/customer/' + c.id, icon: 'user' })) },
                  { group: 'Companies', items: (r.companies || []).map(co => ({ title: co.name, sub: 'Company', url: 'customers/#/company/' + co.id, icon: 'building' })) }].filter(g => g.items.length); } catch (e2) { /* */ }
    }
    if (my !== seq) return;
    const apps = $$('#hmGrid .hm-app').filter(a => !a.hidden).slice(0, 4).map(a => ({ title: a.querySelector('b').textContent, sub: (a.querySelector('small') || {}).textContent || '', href: a.getAttribute('href'), id: a.dataset.app }));
    const appsHtml = apps.length ? `<div class="hm-cu-h">${icon('grid')}Modules</div>${apps.map(a => `<a class="hm-cu-i hm-sr-i" href="${U.esc(a.href)}"><span class="hm-sr-ic t-slate">${icon('grid')}</span><span><b>${U.esc(a.title)}</b><small>${U.esc(a.sub)}</small></span>${icon('arrow-right', 'hm-sr-go')}</a>`).join('')}` : '';
    const n = groups.reduce((t, g) => t + g.items.length, 0);
    box.innerHTML = appsHtml + groups.map(g => `<div class="hm-cu-h">${U.esc(g.group)}<span>${g.items.length}</span></div>${g.items.map(item).join('')}`).join('')
      + (!n && !apps.length ? `<div class="hm-cu-e">${icon('search')}Nothing found for “${U.esc(q)}”</div>` : '')
      + `<div class="hm-sr-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>`;
    box.hidden = false;
    const first = box.querySelector('.hm-cu-i'); if (first) first.classList.add('active');
  }, 220);
  s.addEventListener('input', run);
  s.addEventListener('focus', () => { if (s.value.trim().length >= 2 && box.innerHTML) box.hidden = false; });
  box.addEventListener('mousemove', e => { const a = e.target.closest('.hm-cu-i'); if (a && !a.classList.contains('active')) { $$('.hm-cu-i', box).forEach(x => x.classList.toggle('active', x === a)); } });
  if (!bindGlobalSearch.once) { bindGlobalSearch.once = true; document.addEventListener('click', e => { const b = $('#hmCuRes'); if (b && !e.target.closest('.hm-search-w')) b.hidden = true; }); }
}

/* ------------------- v103: notifications (the bell) ------------------- */
// Everything waiting for someone, from every module (customer payments, documents, deposit-refund answers,
// check-outs to approve…): checked every 30 seconds and when the page comes back; new ones pop up. Seen / read
// is kept per user (dw.user_prefs) — another sign-in starts fresh.
const NF = { items: [], keys: null, timer: null, open: false, err: false };
const NF_META = { payment: ['coins', 'green'], documents: ['idcard', 'orange'], refund: ['wallet', 'violet'], attendance: ['clock', 'sky'] };
const nfSeen = () => { const v = Prefs.get('notif.seen'); return v ? Date.parse(v) : 0; };
const nfRead = () => new Set(Prefs.get('notif.read') || []);
const nfUnread = it => Date.parse(it.at) > nfSeen() && !nfRead().has(it.key);
function nfAgo(iso) {
  const d = (Date.now() - Date.parse(iso)) / 1000;
  if (d < 60) return 'just now'; if (d < 3600) return `${Math.floor(d / 60)} min ago`; if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  if (d < 172800) return 'yesterday'; return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}
function nfBadge() {
  const n = NF.items.filter(nfUnread).length, b = $('#hmBadge'), bell = $('#hmBell'); if (!b) return;
  b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n);
  bell.classList.toggle('has', n > 0); bell.title = n ? `${n} new notification${n === 1 ? '' : 's'}` : 'Notifications';
}
function nfPaint() {
  const pop = $('#hmNfPop'); if (!pop || pop.hidden) return;
  const day = iso => { const d = new Date(iso), t = new Date(); t.setHours(0, 0, 0, 0); return d >= t ? 'Today' : d >= new Date(t.getTime() - 86400000) ? 'Yesterday' : 'Earlier'; };
  const groups = {}; NF.items.forEach(it => { (groups[day(it.at)] = groups[day(it.at)] || []).push(it); });
  const unread = NF.items.filter(nfUnread).length;
  pop.innerHTML = `<div class="hm-nf-h"><div><b>Notifications</b><small>${NF.items.length ? `${NF.items.length} waiting${unread ? ` · ${unread} new` : ''}` : 'Nothing waiting'}</small></div>
      ${unread ? `<button type="button" class="hm-nf-all" data-nf-all>${icon('check')}Mark all read</button>` : ''}</div>
    <div class="hm-nf-list">${NF.err && !NF.items.length ? `<div class="hm-nf-empty">${icon('alert')}<b>Could not check</b><small>Trying again in a moment.</small></div>`
      : !NF.items.length ? `<div class="hm-nf-empty">${icon('check')}<b>You are all caught up</b><small>Customer payments, documents, deposit answers and check-outs to approve appear here.</small></div>`
      : ['Today', 'Yesterday', 'Earlier'].filter(g => groups[g]).map(g => `<div class="hm-nf-g">${g}</div>${groups[g].map(it => { const m = NF_META[it.kind] || ['info', 'slate'];
        return `<a class="hm-nf-i ${nfUnread(it) ? 'new' : ''}" href="${ROOT}${U.esc(it.url)}" data-nf="${U.esc(it.key)}"><span class="hm-nf-ic t-${m[1]}">${icon(m[0])}</span>
          <span class="hm-nf-t"><b>${U.esc(it.title)}</b><small>${U.esc(tidy(it.detail))}</small><em>${U.esc(it.module)} · ${nfAgo(it.at)}</em></span>${nfUnread(it) ? '<i class="hm-nf-dot" aria-label="new"></i>' : ''}</a>`; }).join('')}`).join('')}</div>
    <div class="hm-nf-f">${icon('refresh')}Updated ${NF.at ? nfAgo(NF.at) : '…'} · checks every 30 seconds</div>`;
}
async function nfLoad() {
  if (!API.token || $('#home').hidden) return;
  try {
    await Prefs.load();
    const r = await API.call('dw_notifications', { p_since: null });
    const items = r.items || [], fresh = NF.keys ? items.filter(it => !NF.keys.has(it.key)) : [];
    NF.keys = new Set(items.map(it => it.key)); NF.items = items; NF.at = new Date().toISOString(); NF.err = false;
    nfBadge(); nfPaint();
    if (fresh.length === 1) Toast.show(fresh[0].title, 'info', `${fresh[0].detail || ''} — ${fresh[0].module}`, 7000);
    else if (fresh.length > 1) Toast.show(`${fresh.length} new notifications`, 'info', fresh.slice(0, 3).map(f => f.title).join(' · '), 7000);
  } catch (e) {
    if (/could not find|does not exist|schema cache/i.test(e.message)) { const n = $('#hmNf'); if (n) n.hidden = true; clearInterval(NF.timer); return; }   // database not updated yet
    NF.err = true; nfPaint();
  }
}
function bindNotifications() {
  const bell = $('#hmBell'), pop = $('#hmNfPop'); if (!bell) return;
  const close = () => { pop.hidden = true; bell.setAttribute('aria-expanded', 'false'); };
  bell.addEventListener('click', e => { e.stopPropagation(); if (!pop.hidden) return close(); pop.hidden = false; bell.setAttribute('aria-expanded', 'true');
    if (!NF.keys) pop.innerHTML = `<div class="hm-nf-h"><div><b>Notifications</b><small>Checking…</small></div></div><div class="hm-nf-list">${'<div class="hm-sr-sk"><i></i><span><b></b><small></small></span></div>'.repeat(3)}</div>`;
    else nfPaint(); nfLoad(); });
  pop.addEventListener('click', e => {
    if (e.target.closest('[data-nf-all]')) { Prefs.set('notif.seen', new Date().toISOString()); Prefs.set('notif.read', []); nfBadge(); nfPaint(); return; }
    const a = e.target.closest('[data-nf]');
    if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) {   // marked read (saved now, not later: the page is left), then the exact place opens
      e.preventDefault(); const r = [...nfRead(), a.dataset.nf].slice(-300); Prefs.map = Prefs.map || {}; Prefs.map['notif.read'] = r; nfBadge();
      Promise.race([API.call('dw_pref_set', { p_key: 'notif.read', p_value: r }).catch(() => null), new Promise(res => setTimeout(res, 1500))]).then(() => { location.href = a.href; });
    } else if (a) { Prefs.set('notif.read', [...nfRead(), a.dataset.nf].slice(-300)); nfBadge(); }
  });
  clearInterval(NF.timer); NF.timer = setInterval(nfLoad, 30000);
  if (!bindNotifications.once) {   // page-wide listeners: once (the home page is drawn again after the company name loads)
    bindNotifications.once = true;
    const shut = () => { const p2 = $('#hmNfPop'), b2 = $('#hmBell'); if (p2 && !p2.hidden) { p2.hidden = true; if (b2) b2.setAttribute('aria-expanded', 'false'); } };
    document.addEventListener('click', e => { if (!e.target.closest('#hmNf')) shut(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) nfLoad(); }); window.addEventListener('focus', () => nfLoad());
  }
  nfLoad();
}
// Warm the browser cache for the modules this person can open → instant module switch
function prefetch(apps) {
  const go = () => apps.forEach(a => (a.assets || []).forEach(src => {
    const href = ROOT + a.path + src;
    if (document.querySelector(`link[rel=prefetch][href="${href}"]`)) return;
    const l = document.createElement('link'); l.rel = 'prefetch'; l.href = href; document.head.appendChild(l);
  }));
  (window.requestIdleCallback || (f => setTimeout(f, 600)))(go);
}
async function loadCompany() {
  if (company !== undefined || !Apps.canOpen('cc', user)) return;
  company = null;
  try {
    const r = await API.call('cc_query', { p_req: { table: 'app_settings', op: 'select', filters: [{ col: 'key', op: 'eq', val: 'company' }] } });
    const row = r && r.data && r.data[0];
    if (row && row.value) { company = row.value; if (!$('#home').hidden) showHome(); }
  } catch (e) { /* not set up yet or no access: keep the default name */ }
}

/* ------------------------------ boot ------------------------------ */
API.onExpired = () => { API.clearSession(); API.token = null; user = null; showLogin('Your session has expired. Please sign in again.'); };
document.addEventListener('keydown', e => {
  const home = $('#home');
  if (home && !home.hidden && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); const s = $('#hmSearch'); if (s) s.focus(); }
});

(async function boot() {
  bindLogin();
  try { API.init(); } catch (e) { showLogin(e.message); return hideBoot(); }
  const s = API.loadSession();
  const expired = params.has('expired'), denied = params.get('denied');
  if (!NEXT) cleanUrl();
  if (s && s.token && !expired) {
    try {
      user = await API.fastSession(() => { showLogin('Your session has expired. Please sign in again.'); });   // saved user at once
      if (!user) throw new Error('no session');
      if (!goNext()) {
        cleanUrl(); showHome();
        const app = denied && Apps.list.find(a => a.id === denied);
        if (app) Toast.warn(`No access to the ${app.full}`, 'Ask an administrator for access.');
      }
      return hideBoot();
    } catch (e) { API.clearSession(); API.token = null; }
  }
  if (expired) API.clearSession();
  showLogin(expired ? 'Your session has expired. Please sign in again.' : '');
  hideBoot();
})();
})();
