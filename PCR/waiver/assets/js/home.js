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
const { API, $, $$, icon, U, Toast, Modal, Apps, Theme, ROOT, Brand, Perms } = window.PCR;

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
      API.token = r.token; user = r.user;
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
  API.clearSession(); API.token = null; user = null; company = undefined;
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
        <div>
          <div class="hm-chip"><span class="hm-chip-logo"><img src="${Brand.prsMark}" alt="PRS"></span><b>${U.esc(today)}</b></div>
          <h1>${greeting()}, ${U.esc(first)}</h1>
          <p>Open any area of <b>PRS</b> · Premium Rental Solution from your personalised workspace.</p>
        </div>
        <div class="hm-search-w"><label class="hm-search">${icon('search')}<input id="hmSearch" type="search" placeholder="${Apps.canOpen('cu', u) ? 'Search apps or customers… (name, mobile, Emirates ID)' : 'Search apps… (cash, claims, vehicles)'}" autocomplete="off"><kbd>Ctrl K</kbd></label>
          <div class="hm-cu-res" id="hmCuRes" hidden></div></div>
      </div>
      <div class="hm-grid" id="hmGrid">
        ${apps.filter(a => !a.system).map(a => `<a class="hm-app" href="${Apps.href(a)}" data-app="${a.id}" data-keys="${U.esc(a.keys)}">
            <span class="hm-icon hm-${a.art}">${art(a.art, a.icon)}</span>
            <b>${U.esc(a.full)}</b><small>${U.esc(a.desc)}</small>
            <span class="hm-open">Open ${icon('arrow-right')}</span>
          </a>`).join('') || `<div class="hm-empty">${icon('lock')}<b>No modules yet</b><small>Ask an administrator to give your user access.</small></div>`}
      </div>
    </main>
    <footer class="hm-foot">${icon('lock')}Signed in as <b>${U.esc(u.username || '')}</b> · one sign-in for every module · <span class="hm-prs"><img class="hm-foot-prs" src="${Brand.prsMark}" alt="PRS"> Premium Rental Solution ${PCR.VERSION}</span> · <kbd>Ctrl</kbd>+click a module to open it in a new tab</footer>`;
  const themeBtn = () => { Theme.toggle(); $('#hmTheme').innerHTML = icon(Theme.get() === 'dark' ? 'sun' : 'moon'); const t = $('#hmUm [data-um="theme"]'); if (t) t.innerHTML = `${icon(Theme.get() === 'dark' ? 'sun' : 'moon')}<span>${Theme.get() === 'dark' ? 'Light mode' : 'Dark mode'}<small>Switch the colour theme</small></span>`; };
  $('#hmTheme').addEventListener('click', themeBtn);
  bindUserMenu(themeBtn);
  const s = $('#hmSearch');
  s.addEventListener('input', () => {
    const q = s.value.trim().toLowerCase();
    $$('#hmGrid .hm-app').forEach(a => { a.hidden = !!q && !a.dataset.keys.includes(q) && !a.textContent.toLowerCase().includes(q); });
  });
  s.addEventListener('keydown', e => {
    if (e.key === 'Escape') { $('#hmCuRes').hidden = true; return; }
    if (e.key === 'Enter') { const a = $$('#hmGrid .hm-app').find(x => !x.hidden) || $('#hmCuRes .hm-cu-i'); if (a) a.click(); }
  });
  if (Apps.canOpen('cu', u)) bindCustomerSearch(s);
  document.title = 'Home · PRS · Premium Rental Solution';
  prefetch(apps);
  loadCompany();
}
// Customers Base on the home page: search customers / companies from the home search box
function bindCustomerSearch(s) {
  const box = $('#hmCuRes'); let seq = 0;
  const run = U.debounce(async () => {
    const q = s.value.trim(), my = ++seq;
    if (q.length < 2) { box.hidden = true; return; }
    try {
      const r = await API.call('cu_search', { p_q: q, p_limit: 8 });
      if (my !== seq) return;
      const href = id => ROOT + 'customers/#/' + id;
      const rows = [...(r.customers || []).map(c => `<a class="hm-cu-i" href="${href('customer/' + c.id)}"><span class="hm-cu-av">${U.esc(U.initials(c.name))}</span><span><b>${U.esc(c.name)}</b>
          <small>${[c.driver_of ? 'Driver of ' + U.esc(c.main_name || '') : c.category === 'resident' ? 'UAE resident' : c.category === 'tourist' ? 'Tourist' : 'Customer', c.mobile ? '+' + U.esc(c.mobile) : '', c.companies ? U.esc(c.companies) : ''].filter(Boolean).join(' · ')}</small></span>${c.complete ? '' : '<i>incomplete</i>'}</a>`),
        ...(r.companies || []).map(co => `<a class="hm-cu-i" href="${href('company/' + co.id)}"><span class="hm-cu-av co">${icon('building')}</span><span><b>${U.esc(co.name)}</b><small>Company · ${co.members} customer${co.members === 1 ? '' : 's'}</small></span></a>`)];
      box.innerHTML = `<div class="hm-cu-h">${icon('people')}Customers Base</div>${rows.join('') || `<div class="hm-cu-e">No customer matches “${U.esc(q)}”</div>`}
        <a class="hm-cu-all" href="${ROOT}customers/#/customers/all">Open the Customers Base ${icon('arrow-right')}</a>`;
      box.hidden = false;
    } catch (e) { box.hidden = true; }
  }, 220);
  s.addEventListener('input', run);
  document.addEventListener('click', e => { if (!e.target.closest('.hm-search-w')) box.hidden = true; });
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
