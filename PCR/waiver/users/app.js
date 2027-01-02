/* =====================================================================
   PRS · Users & Access  (users/app.js)
   ---------------------------------------------------------------------
   ONE user list for every module (Deposit Waiver, Collection Center,
   Vehicles Center). Opened from the app switcher or the user menu.

   Views (hash routes)
     #/users          list of users (administrators)
     #/user/new       create a user
     #/user/<id>      edit a user: Access · Profile · Security · Activity
     #/matrix         access overview: every user × every area
     #/activity       sign-in & change log
     #/me             my profile, photo and what I can do
     #/password       change my password, sign out other devices
     #/guide          how access works

   Database (migrations/SQL_010.sql): prs_list_users, prs_save_user,
   prs_delete_user, prs_end_sessions, prs_activity; profile photo via
   cc_update_profile, password via dw_change_password.
   ===================================================================== */
(function () {
'use strict';
const { API, U, $, $$, icon, Toast, Modal, DataTable, Exporter, Libs, Perms, Shell, Theme, ROOT, avatarHtml } = window.PCR;

const MODS = Perms.modules;
const ACTS = ['view', 'add', 'edit', 'delete', 'import', 'export'];
const ACT_LABEL = Perms.actions;
const ACT_HELP = {
  view: 'Can open and see this area', add: 'Can add new entries', edit: 'Can change existing entries',
  delete: 'Can delete entries', import: 'Can upload / import files', export: 'Can download Excel / PDF / print'
};
const AREA = Object.fromEntries(MODS.flatMap(m => m.areas.map(a => [a[0], { key: a[0], label: a[1], desc: a[2], acts: a[3], mod: m }])));

const S = { me: null, users: [], loaded: false, missing: false, view: null, E: null, tab: 'access', dirty: false, tables: {}, activity: null, actUser: '' };
const isAdmin = () => Perms.isAdmin(S.me);
const clone = o => JSON.parse(JSON.stringify(o || {}));
const sortPerms = p => Object.fromEntries(Object.keys(p).sort().map(k => [k, ACTS.filter(a => (p[k] || []).includes(a))]).filter(([, v]) => v.length));
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------------------------------------------------------------------
   Permission helpers (presets, templates)
   --------------------------------------------------------------------- */
const Preset = {
  none: () => [],
  view: a => a.acts.includes('view') ? ['view'] : [],
  standard: a => {
    if (/\.settings$/.test(a.key)) return a.acts.includes('view') ? ['view'] : [];
    if (a.key === 'cc.backup') return ['export'];
    return a.acts.filter(x => x !== 'delete');
  },
  full: a => a.acts.slice()
};
const PRESET_LABEL = { none: 'No access', view: 'View only', standard: 'Standard', full: 'Full' };
function applyPreset(perms, modId, kind) {
  const m = MODS.find(x => x.id === modId);
  m.areas.forEach(a => { const v = Preset[kind](AREA[a[0]]); if (v.length) perms[a[0]] = v; else delete perms[a[0]]; });
  return perms;
}
function presetOf(perms, modId) {
  const m = MODS.find(x => x.id === modId);
  return Object.keys(Preset).find(kind => m.areas.every(a => sameJSON(ACTS.filter(x => (perms[a[0]] || []).includes(x)), ACTS.filter(x => Preset[kind](AREA[a[0]]).includes(x))))) || '';
}
// v132: the Tools Box is open for everyone unless an administrator takes a section away (the returning customers belong to the rentals)
const TOOLS_START = () => ({ 'tb.nrm': ['view', 'add', 'edit'], 'tb.quote': ['view'], 'tb.parking': ['view'], 'tb.parkpatch': ['view'], 'tb.link': ['view'], 'tb.pdf': ['view'] });
const TEMPLATES = [
  { id: 'viewer', label: 'Viewer · every module, view only', build: () => { const p = {}; MODS.forEach(m => applyPreset(p, m.id, 'view')); return p; } },
  { id: 'cashier', label: 'Accounts / cashier · Collection Center', build: () => { const p = applyPreset(TOOLS_START(), 'cc', 'standard'); delete p['cc.backup']; return p; } },
  { id: 'agent', label: 'Collections agent · Deposit Waiver', build: () => ({ ...TOOLS_START(), 'dw.dashboard': ['view'], 'dw.collections': ['view', 'edit', 'export'], 'dw.claims': ['view', 'edit'], 'dw.matching': ['view'], 'dw.records': ['view'], 'dw.activity': ['view'] }) },
  { id: 'fleet', label: 'Fleet coordinator · Vehicles Center', build: () => applyPreset(TOOLS_START(), 'vc', 'standard') },
  { id: 'frontdesk', label: 'Front desk · Customers Base', build: () => applyPreset(TOOLS_START(), 'cu', 'standard') },
  { id: 'manager', label: 'Manager · standard in every module (no delete)', build: () => { const p = {}; MODS.forEach(m => applyPreset(p, m.id, 'standard')); return p; } },
  { id: 'everything', label: 'Everything (all actions, not administrator)', build: () => { const p = {}; MODS.forEach(m => applyPreset(p, m.id, 'full')); return p; } }
];
function modSummary(u, modId) {
  if (Perms.isAdmin(u)) return { text: 'Full', tone: 'violet' };
  const p = Perms.of(u), m = MODS.find(x => x.id === modId);
  const areas = m.areas.filter(a => (p[a[0]] || []).length);
  if (!areas.length) return { text: 'No access', tone: 'slate' };
  const del = areas.some(a => p[a[0]].includes('delete'));
  const write = areas.some(a => p[a[0]].some(x => x === 'add' || x === 'edit' || x === 'import'));
  return { text: `${del ? 'Full' : write ? 'Edit' : 'View'} · ${areas.length}/${m.areas.length}`, tone: del ? 'rose' : write ? 'green' : 'blue' };
}
const chip = (text, tone) => `<span class="chip ${tone || ''}" style="--t:var(--${tone || 'slate'});--t-bg:var(--${tone || 'slate'}-bg)">${U.esc(text)}</span>`;
function statusChips(u) {
  const out = [];
  if (Perms.isAdmin(u)) out.push(chip('Administrator', 'violet'));
  out.push(u.is_active === false ? chip('Disabled', 'rose') : chip('Active', 'green'));
  if (u.locked_until) out.push(chip('Locked', 'amber'));
  if (u.sessions) out.push(chip(`Online · ${u.sessions}`, 'sky'));
  return out.join(' ');
}
const when = v => v ? U.fmtTS(v) : '—';
function ago(v) {
  if (!v) return 'never';
  const s = (Date.now() - new Date(v)) / 1000;
  if (s < 90) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago'; if (s < 86400 * 30) return Math.round(s / 86400) + ' days ago';
  return U.fmtDate(new Date(v));
}

/* ---------------------------------------------------------------------
   App shell
   --------------------------------------------------------------------- */
const VIEW_META = {
  users: ['Users', 'One user list for every PRS module'],
  user: ['User', 'Access, profile and security'],
  matrix: ['Access overview', 'Every user and what they can do, area by area'],
  activity: ['Sign-in & change log', 'Sign-ins, user changes and important actions'],
  me: ['My account', 'Your name, photo and what you can do'],
  password: ['Password & devices', 'Change your password and sign out other devices'],
  guide: ['How access works', 'Areas, actions and good practice'],
  files: ['File storage', 'Where uploaded files are kept: the private Storage bucket, not the database']
};
const App = {
  async boot() {
    Exporter.meta = () => ({ company: 'Premium Car Rentals', user: S.me ? S.me.username : '', brand: 'Users & Access' });
    API.onExpired = () => { API.clearSession(); location.replace(ROOT + '?expired=1&next=' + encodeURIComponent('users/' + location.hash)); };
    try { API.init(); } catch (e) { this.hideBoot(); return Toast.err(e.message); }
    const s = API.loadSession();
    if (!s || !s.token) { location.replace(ROOT + '?next=' + encodeURIComponent('users/' + location.hash)); return; }
    const toLogin = () => location.replace(ROOT + '?next=' + encodeURIComponent('users/' + location.hash));
    S.me = await API.fastSession(toLogin);
    if (!S.me) { API.clearSession(); toLogin(); return; }
    $('#app').hidden = false;
    await Shell.mount('users', S.me);
    $$('[data-admin]').forEach(el => { el.hidden = !isAdmin(); });
    $('#newUserBtn').hidden = !isAdmin();
    try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
    this.bind();
    if (isAdmin()) await this.load();
    this.route();
    this.hideBoot();
  },
  hideBoot() { const b = $('#boot'); if (!b) return; b.classList.add('out'); setTimeout(() => b.remove(), 350); },
  bind() {
    window.addEventListener('hashchange', () => this.route());
    window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
    Theme.bindButton($('#themeBtn'));
    $('#refreshBtn').addEventListener('click', async () => { if (isAdmin()) await this.load(true); S.activity = null; this.route(true); });
    $('#sideCollapse').addEventListener('click', () => { const c = $('#app').classList.toggle('collapsed'); try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ } });
    $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('menu-open'));
    $('#nav').addEventListener('click', () => $('#app').classList.remove('menu-open'));
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && S.view === 'user' && S.E) { e.preventDefault(); Editor.save(); }
    });
  },
  async load(manual) {
    const btn = $('#refreshBtn'); btn.disabled = true;
    try {
      const r = await API.call('prs_list_users');
      S.users = r.users || []; S.loaded = true; S.missing = false;
      const me = S.users.find(u => u.id === S.me.id); if (me) { S.me = Object.assign({}, S.me, me); }
      const b = $('[data-badge="users"]'); if (b) b.textContent = S.users.length;
      if (manual) Toast.ok('Users reloaded', U.plural(S.users.length, 'user'));
    } catch (e) {
      S.loaded = true;
      if (/not set up|Could not find|prs_list_users/i.test(e.message)) S.missing = true; else Toast.err('Could not load users', e.message);
    } finally { btn.disabled = false; }
  },
  route(force) {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    let v = parts[0] || (isAdmin() ? 'users' : 'me');
    if (!VIEW_META[v]) v = isAdmin() ? 'users' : 'me';
    if (['users', 'user', 'matrix', 'activity', 'files'].includes(v) && !isAdmin()) { location.replace('#/me'); return; }
    // leaving an editor with unsaved changes?
    const target = location.hash;
    if (S.dirty && S.view === 'user' && (v !== 'user' || parts[1] !== String(S.E && (S.E.id || 'new')))) {
      history.replaceState(null, '', '#/user/' + (S.E.id || 'new'));
      Modal.confirm('Discard changes?', 'This user has unsaved changes. Leave without saving?', 'Discard', true).then(ok => { if (ok) { S.dirty = false; location.hash = target; } });
      return;
    }
    S.view = v;
    $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === (v === 'user' && parts[1] === 'new' ? 'new' : v === 'user' ? 'users' : v)));
    $$('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
    const meta = VIEW_META[v];
    $('#pageTitle').textContent = meta[0]; $('#pageSub').textContent = meta[1];
    Shell.title(meta[0]);
    const el = $('#view-' + v);
    if (S.missing && ['users', 'user', 'matrix', 'activity'].includes(v)) { el.innerHTML = missingHtml(); return; }
    Views[v](el, parts.slice(1), force);
    $('.views').scrollTop = 0; window.scrollTo(0, 0);
  }
};
function missingHtml() {
  return `<div class="card empty-state us-empty"><div class="dz-ico">${icon('database')}</div><h3>Run the new database update first</h3>
    <p>Users &amp; access needs <b>migrations/SQL_010.sql</b>. Open Supabase → SQL Editor, paste the file and press Run. Nothing existing is changed.</p>
    <button class="btn btn-primary" onclick="location.reload()">${icon('refresh')}Reload</button></div>`;
}

/* ---------------------------------------------------------------------
   Views
   --------------------------------------------------------------------- */
const Views = {
  /* File storage (v69): files move from the database (500 MB) to the private Storage bucket "prs-files" */
  async files(el) {
    const esc = U.esc;
    const P = window.PCR, F = P.Files, kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
    el.innerHTML = `<div class="card" style="padding:16px">${P.Skel.lines([18, 14, 40, 40, 40, 40])}</div>`;
    // v87: the function checks itself — version, its key, database access and bucket access
    const NEED = 'v87';
    const [st, chk] = await Promise.all([API.call('files_status').catch(e => ({ error: e.message })),
      F.post({ action: 'check' }).catch(e => F.post({ action: 'ping' }).then(p => Object.assign({ old: true }, p)).catch(() => ({ down: e.message })))]);
    if (st.error) { el.innerHTML = `<div class="card empty-state us-empty"><div class="dz-ico">${icon('database')}</div><h3>Run migrations/SQL_041.sql first</h3><p>${esc(st.error)}</p></div>`; return; }
    const k = st.kinds || [], dbN = k.reduce((t, x) => t + x.db_n, 0), dbB = k.reduce((t, x) => t + Number(x.db_bytes), 0), stN = k.reduce((t, x) => t + x.st_n, 0);
    const oldFn = !chk.down && (chk.old || (chk.version && chk.version < NEED));
    const ready = !chk.down && !oldFn && chk.ok && st.bucket;
    let last = null; try { last = JSON.parse(localStorage.getItem('prs_sweep_last') || 'null'); } catch (e) { /* */ }
    const deploy = `<ol class="fs-steps"><li>Supabase → <b>Edge Functions</b> → <b>prs-files</b> (or <b>Deploy a new function</b> named <code>prs-files</code>).</li>
        <li><b>Code</b> → replace everything with the file <code>supabase/functions/prs-files/index.ts</code> from this release (version ${NEED}) → <b>Deploy</b>.</li>
        <li>In the function's <b>Settings</b>: <b>Verify JWT with legacy secret</b> = <b>OFF</b> → Save.</li>
        <li>Come back here and press <b>Refresh</b> — the checks below must all be green, then press <b>Move now</b>.</li></ol>`;
    const row = (lbl, good, txt) => `<div class="fs-chk ${good ? 'ok' : 'bad'}">${icon(good ? 'check' : 'alert')}<b>${lbl}</b><span>${esc(txt)}</span></div>`;
    el.innerHTML = `
      ${!st.bucket ? `<div class="notice rose">${icon('alert')}<span><b>The Storage bucket "prs-files" is missing.</b> Run migrations/SQL_041.sql in Supabase → SQL Editor.</span></div>` : ''}
      ${!ready ? `<div class="notice rose">${icon('alert')}<span><b>${chk.down ? 'The Edge Function "prs-files" is not reachable' : oldFn ? `The Edge Function "prs-files" is an old version (${esc(chk.version || 'v69')})` : 'The Edge Function "prs-files" cannot reach the database or the bucket'}</b>
        — uploaded files stay in the database until this is fixed.${oldFn ? ' The old version sends the new secret key the way Supabase no longer accepts ("Invalid JWT"), so every move failed.' : ''}${chk.down ? '<br>' + esc(chk.down) : ''}${deploy}</span></div>` : ''}
      <div class="card"><div class="card-head"><h3>${icon('shield')}Checks</h3><span class="spacer"></span><button class="btn btn-xs" id="fsRe">${icon('refresh')}Refresh</button></div><div class="card-body fs-chks">
        ${row('Edge Function', !chk.down && !oldFn, chk.down ? 'not reachable' : `version ${chk.version || '?'}${oldFn ? ` — needs ${NEED}` : ''}`)}
        ${!chk.down && !oldFn ? row('Key in the function', !!chk.key && chk.key !== 'missing', chk.key || '—') + row('Database access', chk.db === 'ok', chk.db === 'ok' ? 'ok' : chk.db || '—') + row('Bucket access', chk.storage === 'ok', chk.storage === 'ok' ? 'ok' : chk.storage || '—') : ''}
        ${row('Bucket "prs-files"', !!st.bucket, st.bucket ? 'exists (private)' : 'missing')}
        ${last ? row('Last background move', last.ok !== false || ready, `${when(last.at)} · ${last.ok === false ? `${ready ? 'earlier attempt failed (before the fix): ' : ''}${last.error || 'failed'}` : `${last.moved || 0} moved${last.left ? `, ${last.left} left` : ''}`}`) : ''}
      </div></div>
      <div class="card"><div class="card-head"><h3>${icon('database')}Files</h3><span class="spacer"></span><span class="chip ${ready ? 't-green' : 't-rose'}">${ready ? 'Storage ready' : 'Storage not ready'}</span></div>
        <div class="card-body"><table class="tbl"><thead><tr><th>Kind</th><th class="right">Still in the database</th><th class="right">Size</th><th class="right">In Storage</th></tr></thead>
          <tbody>${k.map(x => `<tr><td>${esc(x.kind)}</td><td class="right">${x.db_n}</td><td class="right">${x.db_n ? kb(Number(x.db_bytes)) : '—'}</td><td class="right">${x.st_n}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td><b>Total</b></td><td class="right"><b>${dbN}</b></td><td class="right"><b>${dbN ? kb(dbB) : '—'}</b></td><td class="right"><b>${stN}</b></td></tr></tfoot></table>
          <p class="muted small mt">New files go to Storage right after they are uploaded. Each copy is read back and compared (SHA-256) before the database copy is cleared — a file is never only half moved. Database size now: ${kb(Number(st.db_size || 0))} of 500 MB.${st.trash ? ` · ${st.trash} deleted file(s) waiting to be removed from Storage.` : ''}</p>
          ${st.oldest_waiting ? `<p class="small mt">Oldest rental file still in the database: ${esc(when(st.oldest_waiting))}.</p>` : ''}
          <div class="us-move"><button class="btn btn-primary" id="fsMove" ${ready && (dbN || st.trash) ? '' : 'disabled'}>${icon('upload')}Move now</button><span class="muted small" id="fsMsg">${dbN ? `${dbN} file(s) · ${kb(dbB)} to move` : 'Everything is in Storage.'}</span></div>
          <div class="us-prog" id="fsProg" hidden><i style="width:0%"></i></div><div id="fsErr"></div></div></div>
      <div id="fsSpace"></div>`;
    Views.space($('#fsSpace', el), kb);
    const re = $('#fsRe', el); if (re) re.onclick = () => Views.files(el);
    const btn = $('#fsMove', el); if (!btn) return;
    btn.onclick = async () => {
      btn.disabled = true; const prog = $('#fsProg', el), bar = prog.querySelector('i'), msg = $('#fsMsg', el); prog.hidden = false;
      let moved = 0, failed = 0, errs = [], guard = 0;
      try {
        for (;;) {
          const r = await F.post({ action: 'sweep', token: API.token, rounds: 3 });
          moved += r.moved; failed += r.failed; errs = errs.concat(r.errors || []);
          const done = moved, total = moved + r.left; bar.style.width = (total ? Math.round(done / total * 100) : 100) + '%';
          msg.textContent = `${moved} moved${failed ? ` · ${failed} not moved (kept in the database)` : ''} · ${r.left} left`;
          if ((!r.moved && !r.trashed) || r.left <= 0 || ++guard > 400) break;
        }
        Toast.ok('Files moved to Storage', `${moved} file(s)${failed ? ` · ${failed} kept in the database` : ''}`);
        try { localStorage.setItem('prs_sweep_last', JSON.stringify({ at: new Date().toISOString(), ok: !failed || moved > 0, moved, failed, left: 0, error: errs[0] || '' })); } catch (e) { /* */ }
      } catch (e) { Toast.err('Moving stopped', e.message); }
      if (errs.length) $('#fsErr', el).innerHTML = `<div class="notice amber mt">${icon('alert')}<span>${errs.slice(0, 5).map(esc).join('<br>')}</span></div>`;
      setTimeout(() => Views.files(el), 1200);
    };
  },
  /* v125: what uses the space in the database (SQL_089) */
  async space(box, kb) {
    box.innerHTML = `<div class="card" style="padding:14px 16px">${window.PCR.Skel.lines([16, 22, 22, 22])}</div>`;
    let d; try { d = await API.call('prs_space'); } catch (e) { box.innerHTML = /not set up|prs_space/i.test(e.message) ? `<div class="notice">${icon('info')}<span>Run migrations/SQL_089.sql to see what uses the space in the database.</span></div>` : ''; return; }
    if (!box.isConnected) return;
    const N = { ra: 'Rentals & Reservations', cc: 'Collection Center', cu: 'Customers Base', vc: 'Vehicles Center', tr: 'Traffic (fines, Salik)', dw: 'Deposit Waiver, users, sign-ins', ap: 'Attendance & Payroll', tb: 'Tools', nrm: 'NRM contracts', sys: 'Supabase’s own tables' };
    const LIM = 500 * 1048576, sum = d.areas.reduce((t, a) => t + a.bytes, 0), rest = Math.max(0, d.db - sum), A = d.areas.map(a => [N[a.area] || a.area, a.bytes, a.rows]).concat(rest > 65536 ? [['Database system', rest, null]] : []), top = Math.max(...A.map(a => a[1]));
    box.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('layers')}Space in the database</h3><span class="spacer"></span><span class="chip ${d.db > LIM * .8 ? 't-rose' : d.db > LIM * .6 ? 't-amber' : 't-green'}">${kb(d.db)} of 500 MB · ${Math.round(d.db / LIM * 100)}%</span></div>
      <div class="card-body us-sp"><div><table class="tbl"><thead><tr><th>Section</th><th></th><th class="right">Size</th><th class="right">Records</th></tr></thead><tbody>${A.map(a => `<tr><td>${U.esc(a[0])}</td><td class="us-spb"><i style="width:${Math.max(1.5, a[1] / top * 100).toFixed(1)}%"></i></td><td class="right">${kb(a[1])}</td><td class="right muted">${a[2] == null ? '' : U.int(a[2])}</td></tr>`).join('')}</tbody></table></div>
        <div><table class="tbl"><thead><tr><th>Largest tables</th><th class="right">Size</th><th class="right">Search indexes</th></tr></thead><tbody>${d.tables.slice(0, 9).map(t => `<tr><td class="mono small">${U.esc(t.t)}</td><td class="right">${kb(t.bytes)}</td><td class="right muted">${kb(t.idx)}</td></tr>`).join('')}</tbody></table></div></div>
      <p class="muted small us-spn">500 MB is the limit of the Supabase Free plan. Files do not count here once they are in Storage.</p></div>`;
  },
  /* ---------------- users list ---------------- */
  users(el) {
    const all = S.users;
    const f = S.filter || 'all';
    const counts = {
      all: all.length, active: all.filter(u => u.is_active !== false).length, admins: all.filter(u => Perms.isAdmin(u)).length,
      disabled: all.filter(u => u.is_active === false).length, locked: all.filter(u => u.locked_until).length, online: all.filter(u => u.sessions).length
    };
    const rows = all.filter(u => f === 'all' || (f === 'active' && u.is_active !== false) || (f === 'admins' && Perms.isAdmin(u))
      || (f === 'disabled' && u.is_active === false) || (f === 'locked' && u.locked_until) || (f === 'online' && u.sessions));
    el.innerHTML = `
      <div class="us-stats">
        ${[['all', 'Users', 'users', 'indigo'], ['active', 'Active', 'check', 'green'], ['admins', 'Administrators', 'shield', 'violet'], ['online', 'Signed in now', 'user', 'sky'], ['disabled', 'Disabled', 'pause', 'rose'], ['locked', 'Locked', 'lock', 'amber']]
          .map(([k, label, ic, tone]) => `<button class="us-stat ${f === k ? 'on' : ''}" data-filter="${k}" style="--t:var(--${tone});--t-bg:var(--${tone}-bg)"><span class="us-stat-ico">${icon(ic)}</span><span><b>${counts[k]}</b><small>${label}</small></span></button>`).join('')}
      </div>
      <div id="usTable"></div>`;
    $$('[data-filter]', el).forEach(b => b.addEventListener('click', () => { S.filter = b.dataset.filter === S.filter ? 'all' : b.dataset.filter; Views.users(el); }));
    const cols = [
      { key: 'name', label: 'User', get: u => `${u.full_name || ''} ${u.username} ${u.job_title || ''}`, sortGet: u => (u.full_name || u.username).toLowerCase(),
        html: u => `<div class="us-who">${avatarHtml(u, 'us-av')}<div><b>${U.esc(u.full_name || u.username)}</b><small>@${U.esc(u.username)}${u.job_title ? ' · ' + U.esc(u.job_title) : ''}</small></div></div>`, exp: u => u.full_name || u.username },
      { key: 'username', label: 'User ID', hidden: true, get: u => u.username },
      { key: 'status', label: 'Status', get: u => [Perms.isAdmin(u) ? 'Administrator' : '', u.is_active === false ? 'Disabled' : 'Active', u.locked_until ? 'Locked' : ''].filter(Boolean).join(', '), html: u => `<div class="flags">${statusChips(u)}</div>` },
      ...MODS.map(m => ({ key: m.id, label: m.name, get: u => modSummary(u, m.id).text, html: u => { const s = modSummary(u, m.id); return chip(s.text, s.tone); } })),
      { key: 'last', label: 'Last sign-in', get: u => u.last_login_at || '', sortGet: u => u.last_login_at ? +new Date(u.last_login_at) : 0, numeric: true, html: u => `<span title="${U.esc(when(u.last_login_at))}">${U.esc(ago(u.last_login_at))}</span>`, exp: u => when(u.last_login_at) },
      { key: 'perms_at', label: 'Access changed', get: u => u.perms_updated_at || '', html: u => u.perms_updated_at ? `<span class="small muted" title="by ${U.esc(u.perms_updated_by || '')}">${U.esc(ago(u.perms_updated_at))}</span>` : '<span class="small muted">—</span>', exp: u => when(u.perms_updated_at) },
      { key: 'open', label: '', sortable: false, export: false, html: u => `<a class="btn btn-xs" href="#/user/${u.id}">${icon('edit')}Edit</a>` }
    ];
    S.tables.users = new DataTable($('#usTable', el), {
      columns: cols, rowKey: u => u.id, title: 'Users', exportName: 'users', emptyText: 'No user matches this filter.',
      onRowClick: u => { location.hash = '#/user/' + u.id; }, sort: { key: 'name', dir: 'asc' }, pageSize: 50, totals: false,
      toolbar: `<a class="btn btn-sm btn-primary" href="#/user/new">${icon('plus')}New user</a>`
    });
    S.tables.users.setRows(rows);
  },

  /* ---------------- one user ---------------- */
  user(el, parts) { Editor.open(el, parts[0]); },

  /* ---------------- access overview ---------------- */
  matrix(el) {
    const users = S.users.slice().sort((a, b) => (Perms.isAdmin(b) - Perms.isAdmin(a)) || (a.full_name || a.username).localeCompare(b.full_name || b.username));
    const letter = { view: 'V', add: 'A', edit: 'E', delete: 'D', import: 'I', export: 'X' };
    el.innerHTML = `
      <div class="card"><div class="card-head"><div><h3>Who can do what</h3><p>Letters: <b>V</b> view · <b>A</b> add · <b>E</b> edit · <b>D</b> delete · <b>I</b> import · <b>X</b> export. Click a user to change their access.</p></div>
        <div class="btn-group"><button class="btn btn-sm" id="mxXls">${icon('xls')}Excel</button></div></div>
      <div class="us-mx-wrap"><table class="us-mx">
        <thead><tr><th rowspan="2" class="us-mx-user">User</th>${MODS.map(m => `<th colspan="${m.areas.length}" class="us-mx-mod" style="--c:${m.color}">${U.esc(m.name)}</th>`).join('')}</tr>
        <tr>${MODS.map(m => m.areas.map(a => `<th class="us-mx-area" title="${U.esc(a[2])}"><span>${U.esc(a[1])}</span></th>`).join('')).join('')}</tr></thead>
        <tbody>${users.map(u => {
          const p = Perms.of(u), admin = Perms.isAdmin(u);
          return `<tr class="${u.is_active === false ? 'us-mx-off' : ''}" data-id="${u.id}"><td class="us-mx-user"><div class="us-who">${avatarHtml(u, 'us-av sm')}<div><b>${U.esc(u.full_name || u.username)}</b><small>@${U.esc(u.username)}${u.is_active === false ? ' · disabled' : ''}</small></div></div></td>
            ${admin ? `<td colspan="${MODS.reduce((n, m) => n + m.areas.length, 0)}" class="us-mx-admin">${icon('shield')} Administrator — full access to everything, including users</td>`
              : MODS.map(m => m.areas.map(a => { const acts = p[a[0]] || []; return `<td class="us-mx-cell ${acts.length ? (acts.includes('delete') ? 'd' : acts.some(x => x !== 'view' && x !== 'export') ? 'w' : 'r') : ''}" title="${U.esc(a[1])}: ${U.esc(acts.map(x => ACT_LABEL[x]).join(', ') || 'no access')}">${acts.map(x => letter[x]).join('')}</td>`; }).join('')).join('')}</tr>`;
        }).join('')}</tbody></table></div></div>`;
    $$('tbody tr', el).forEach(tr => tr.addEventListener('click', () => { location.hash = '#/user/' + tr.dataset.id; }));
    $('#mxXls', el).addEventListener('click', async () => {
      try { await Libs.load('xlsx'); } catch (e) { return Toast.err('Could not load the Excel library'); }
      const cols = [{ label: 'User', get: u => u.full_name || u.username }, { label: 'User ID', get: u => u.username }, { label: 'Status', get: u => u.is_active === false ? 'Disabled' : 'Active' },
        { label: 'Administrator', get: u => Perms.isAdmin(u) ? 'Yes' : '' },
        ...MODS.flatMap(m => m.areas.map(a => ({ label: `${m.name} · ${a[1]}`, get: u => Perms.isAdmin(u) ? 'All' : (Perms.of(u)[a[0]] || []).map(x => ACT_LABEL[x]).join(', ') })))];
      Exporter.sheet(cols, users, `PRS_access_overview_${U.todayISO()}`, 'xlsx', 'Access');
    });
  },

  /* ---------------- sign-in & change log ---------------- */
  async activity(el, parts, force) {
    if (force || !S.activity || S.activityFor !== S.actUser) {
      el.innerHTML = `<div class="card" style="padding:14px">${PCR.Skel.table(8)}</div>`;
      try { S.activity = await API.call('prs_activity', { p_username: S.actUser || null, p_limit: 1000 }); S.activityFor = S.actUser; }
      catch (e) { el.innerHTML = /Could not find|not set up/i.test(e.message) ? missingHtml() : `<div class="notice rose">${icon('alert')}<span>${U.esc(e.message)}</span></div>`; return; }
    }
    el.innerHTML = `<div class="us-actbar"><label class="field us-inline"><span>User</span><select class="select" id="actUser"><option value="">Everyone</option>${S.users.map(u => `<option value="${U.esc(u.username)}" ${S.actUser === u.username ? 'selected' : ''}>${U.esc(u.full_name || u.username)} (@${U.esc(u.username)})</option>`).join('')}</select></label>
      <span class="muted small">Last ${U.int(S.activity.length)} entries · sign-ins, user changes, imports, restores and deletions</span><span style="flex:1"></span>${PCR.Shell.logsBtn('')}</div><div id="actTable"></div>`;
    const lg = $('[data-logs]', el); if (lg) lg.addEventListener('click', () => PCR.Shell.logs(null, () => Views.activity(el, [], true)));
    $('#actUser', el).addEventListener('change', e => { S.actUser = e.target.value; Views.activity(el, [], true); });
    S.tables.activity = new DataTable($('#actTable', el), {
      columns: activityCols(), rowKey: a => a.id, title: 'Sign-in and change log', exportName: 'prs_activity', pageSize: 50, totals: false, sort: { key: 'at', dir: 'desc' }
    });
    S.tables.activity.setRows(S.activity);
  },

  /* ---------------- my account ---------------- */
  me(el) {
    const u = S.me, p = Perms.of(u), admin = Perms.isAdmin(u);
    el.innerHTML = `
      <div class="us-me">
        <div class="card us-me-card">
          <div class="us-photo">${avatarHtml(u, 'us-av xl')}
            <div class="btn-group"><label class="btn btn-sm">${icon('upload')}Upload photo<input type="file" id="mePhoto" accept="image/png,image/jpeg,image/webp" hidden></label>
            ${u.avatar ? `<button class="btn btn-sm btn-ghost" id="meNoPhoto">${icon('trash')}Remove</button>` : ''}</div>
            <small class="muted">JPG, PNG or WebP · cropped to a square</small></div>
          <div class="grid" style="gap:12px">
            <label class="field"><span>Display name</span><input class="input" id="meName" maxlength="60" value="${U.esc(u.full_name || '')}"></label>
            <div class="us-kv">
              <div><span>User ID</span><b class="mono">@${U.esc(u.username)}</b></div>
              <div><span>Role</span><b>${admin ? 'Administrator' : 'User'}</b></div>
              ${u.job_title ? `<div><span>Job title</span><b>${U.esc(u.job_title)}</b></div>` : ''}
              ${u.email ? `<div><span>Email</span><b>${U.esc(u.email)}</b></div>` : ''}
              ${u.phone ? `<div><span>Phone</span><b>${U.esc(u.phone)}</b></div>` : ''}
            </div>
            <div><button class="btn btn-primary btn-sm" id="meSave">${icon('check')}Save name</button></div>
            <p class="small muted">Your user ID, job title and access are set by an administrator.</p>
          </div>
        </div>
        <div class="card"><div class="card-head"><div><h3>What you can do</h3><p>${admin ? 'Administrator: everything in every module, including users.' : 'Your access in every module. Ask an administrator if something is missing.'}</p></div></div>
          <div class="card-body us-myaccess">${MODS.map(m => {
            const areas = m.areas.filter(a => admin || (p[a[0]] || []).length);
            return `<div class="us-mymod"><div class="us-mymod-h">${Shell.appIcon(Object.assign({ color2: m.color }, m), 'sm')}<b>${U.esc(m.name)}</b>${chip(modSummary(u, m.id).text, modSummary(u, m.id).tone)}</div>
              ${areas.length ? `<ul>${areas.map(a => `<li><span>${U.esc(a[1])}</span><span class="us-acts">${(admin ? a[3] : p[a[0]]).map(x => `<i class="us-act ${x}">${ACT_LABEL[x]}</i>`).join('')}</span></li>`).join('')}</ul>` : '<p class="muted small">No access</p>'}</div>`;
          }).join('')}</div></div>
      </div>`;
    $('#meSave', el).addEventListener('click', () => Me.saveName($('#meName', el).value));
    $('#mePhoto', el).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) Me.photo(f); });
    const rm = $('#meNoPhoto', el); if (rm) rm.addEventListener('click', () => Me.removePhoto());
  },

  /* ---------------- password & devices ---------------- */
  password(el) {
    el.innerHTML = `
      <div class="us-two">
        <div class="card"><div class="card-head"><div><h3>Change password</h3><p>The same password signs you in to every module. At least 8 characters.</p></div></div>
          <form class="card-body grid" style="gap:12px" id="pwForm" autocomplete="off">
            <label class="field"><span>Current password</span><input class="input" type="password" id="pwOld" autocomplete="current-password" required></label>
            <label class="field"><span>New password</span><input class="input" type="password" id="pwNew" autocomplete="new-password" minlength="8" maxlength="72" required></label>
            <div class="us-meter" id="pwMeter"><i></i><span></span></div>
            <label class="field"><span>Confirm new password</span><input class="input" type="password" id="pwNew2" autocomplete="new-password" required></label>
            <div><button class="btn btn-primary" type="submit">${icon('key')}Change password</button></div>
            <p class="small muted">Your other devices are signed out after the change.</p>
          </form></div>
        <div class="card"><div class="card-head"><div><h3>Devices</h3><p>Signed in on a shared or lost computer? Sign out everywhere else.</p></div></div>
          <div class="card-body grid" style="gap:12px">
            <div class="us-kv"><div><span>This device</span><b>${U.esc(navigator.platform || 'Browser')} · signed in</b></div><div><span>Last sign-in</span><b>${U.esc(when(S.me.last_login_at))}</b></div></div>
            <div><button class="btn" id="pwEnd">${icon('logout')}Sign out all other devices</button></div>
          </div></div>
      </div>`;
    const nw = $('#pwNew', el);
    nw.addEventListener('input', () => meter($('#pwMeter', el), nw.value));
    $('#pwForm', el).addEventListener('submit', async e => {
      e.preventDefault();
      const a = $('#pwOld', el).value, b = nw.value, c = $('#pwNew2', el).value;
      if (b.length < 8) return Toast.warn('The new password must be at least 8 characters.');
      if (b !== c) return Toast.warn('The new password and confirmation do not match.');
      try { await API.call('dw_change_password', { p_old: a, p_new: b }); e.target.reset(); meter($('#pwMeter', el), ''); Toast.ok('Password changed', 'Other devices were signed out.'); }
      catch (err) { Toast.err('Password not changed', err.message); }
    });
    $('#pwEnd', el).addEventListener('click', async () => {
      if (!(await Modal.confirm('Sign out other devices?', 'Every other browser and device signed in with your user is signed out. This one stays signed in.', 'Sign out others'))) return;
      try { const r = await API.call('prs_end_sessions', { p_id: null }); Toast.ok('Done', `${U.plural(r.ended || 0, 'other session')} ended`); }
      catch (err) { Toast.err('Could not sign out other devices', /Could not find|not set up/i.test(err.message) ? 'Run migrations/SQL_010.sql first.' : err.message); }
    });
  },

  /* ---------------- guide ---------------- */
  guide(el) {
    el.innerHTML = `
      <div class="card"><div class="card-body us-guide">
        <h3>${icon('shield')} One user, one password, every module</h3>
        <p>Every person has one user ID and password for all of PRS. What they see and can change is set here, per <b>area</b> and per <b>action</b>.
          The database checks the same rules on every save, so hiding a button is never the only protection.</p>
        <div class="us-guide-acts">${ACTS.map(a => `<div><i class="us-act ${a}">${ACT_LABEL[a]}</i><span>${ACT_HELP[a]}</span></div>`).join('')}</div>
        <h4>Good practice</h4>
        <ul>
          <li>Give people only what they need. Start from a ready-made <b>role template</b>, then adjust the ticks.</li>
          <li><b>Delete</b> is shown in red: give it to as few people as possible.</li>
          <li>Ticking Add, Edit, Delete, Import or Export also ticks <b>View</b> (you can’t change what you can’t see).</li>
          <li><b>Administrator</b> means everything, including Users &amp; access. Keep at least two administrators.</li>
          <li>Someone leaving? <b>Disable</b> the user instead of deleting: history keeps their name.</li>
          <li>Users created before PRS v20 keep exactly the access they had until you save new permissions for them.</li>
        </ul>
      </div></div>
      ${MODS.map(m => `<div class="card us-guide-mod"><div class="card-head"><div class="us-who">${Shell.appIcon(Object.assign({ color2: m.color }, m))}<div><h3>${U.esc(m.name)}</h3><p>${m.areas.length} areas</p></div></div></div>
        <table class="tbl"><thead><tr><th>Area</th><th>What it covers</th><th>Actions</th></tr></thead><tbody>
        ${m.areas.map(a => `<tr><td><b>${U.esc(a[1])}</b></td><td class="muted">${U.esc(a[2])}</td><td><span class="us-acts">${a[3].map(x => `<i class="us-act ${x}">${ACT_LABEL[x]}</i>`).join('')}</span></td></tr>`).join('')}</tbody></table></div>`).join('')}`;
  }
};

const ACTION_LABEL = {
  login: 'Signed in', user_created: 'User created', user_updated: 'User changed', user_deleted: 'User deleted', sessions_ended: 'Signed out devices',
  cc_restore: 'Collection Center backup restored', vc_import: 'Vehicles imported / updated', vc_vehicle_deleted: 'Vehicle deleted',
  sync: 'Reports synced', remark: 'Remark added', whatsapp: 'WhatsApp message', settings: 'Settings changed'
};
function activityCols() {
  const detail = a => {
    const d = a.details || {};
    if (a.action === 'user_updated' || a.action === 'user_created') return `@${d.user || ''}${(d.changes || []).length ? ' · ' + d.changes.join(', ') : ''}`;
    return Object.entries(d).filter(([, v]) => v != null && v !== '' && typeof v !== 'object').slice(0, 6).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · ');
  };
  return [
    { key: 'at', label: 'When', get: a => a.created_at, sortGet: a => +new Date(a.created_at), html: a => `<span class="nowrap">${U.esc(U.fmtTS(a.created_at))}</span>`, exp: a => U.fmtTS(a.created_at) },
    { key: 'user', label: 'User', get: a => a.username || '', html: a => { const u = S.users.find(x => x.username === a.username); return u ? `<div class="us-who">${avatarHtml(u, 'us-av sm')}<b>${U.esc(u.full_name || u.username)}</b></div>` : `<span class="mono small">${U.esc(a.username || '—')}</span>`; } },
    { key: 'action', label: 'What', get: a => ACTION_LABEL[a.action] || U.titleCase(String(a.action || '').replace(/_/g, ' ')),
      html: a => `${chip(ACTION_LABEL[a.action] || U.titleCase(String(a.action || '').replace(/_/g, ' ')), a.action === 'login' ? 'sky' : /deleted/.test(a.action) ? 'rose' : /user_/.test(a.action) ? 'violet' : 'slate')}` },
    { key: 'contract', label: 'Contract', get: a => a.contract_no || '', html: a => a.contract_no ? `<span class="cno">#${a.contract_no}</span>` : '' },
    { key: 'details', label: 'Details', get: detail, html: a => `<span class="small">${U.esc(detail(a))}</span>` }
  ];
}
function meter(box, pw) {
  let s = 0; if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++;
  const lv = !pw ? 0 : s <= 1 ? 1 : s <= 3 ? 2 : 3;
  box.dataset.lv = lv; box.querySelector('span').textContent = ['', 'Weak', 'Good', 'Strong'][lv];
}
function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const a = new Uint32Array(12); (window.crypto || window.msCrypto).getRandomValues(a);
  return Array.from(a, n => chars[n % chars.length]).join('');
}

/* ---------------------------------------------------------------------
   My account actions
   --------------------------------------------------------------------- */
const Me = {
  async saveName(v) {
    const name = U.clean(v);
    if (!name) return Toast.warn('Enter a display name.');
    try { await API.call('cc_update_profile', { p_name: name, p_avatar: null, p_set_avatar: false }); this.changed({ full_name: name }); Toast.ok('Name saved'); }
    catch (e) { Toast.err('Could not save', e.message); }
  },
  async photo(file) {
    if (!/^image\//.test(file.type)) return Toast.warn('Choose an image file.');
    try {
      const src = typeof createImageBitmap === 'function' ? await createImageBitmap(file) : await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
      const size = 256, c = document.createElement('canvas'); c.width = c.height = size;
      const ctx = c.getContext('2d'), w = src.width, h = src.height, s = Math.min(w, h);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, size, size);
      let data = c.toDataURL('image/webp', .86); if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', .88);
      await API.call('cc_update_profile', { p_name: null, p_avatar: data, p_set_avatar: true });
      this.changed({ avatar: data }); Toast.ok('Photo saved');
    } catch (e) { Toast.err('Photo not saved', e.message || 'The image could not be read.'); }
  },
  async removePhoto() {
    try { await API.call('cc_update_profile', { p_name: null, p_avatar: null, p_set_avatar: true }); this.changed({ avatar: null }); Toast.ok('Photo removed'); }
    catch (e) { Toast.err('Could not remove the photo', e.message); }
  },
  changed(patch) {
    Object.assign(S.me, patch); Shell.setUser(patch);
    const u = S.users.find(x => x.id === S.me.id); if (u) Object.assign(u, patch);
    try { const s = API.loadSession(); if (s && s.user) { Object.assign(s.user, patch); API.saveSession(s, !!localStorage.getItem('dw_session')); } } catch (e) { /* */ }
    if (S.view === 'me') Views.me($('#view-me'));
  }
};

/* ---------------------------------------------------------------------
   User editor
   --------------------------------------------------------------------- */
const Editor = {
  el: null,
  open(el, id) {
    this.el = el;
    if (id === 'new') {
      if (!S.E || !S.E.isNew) {
        S.E = { isNew: true, id: null, username: '', full_name: '', job_title: '', email: '', phone: '', notes: '', is_admin: false, is_active: true, perms: sortPerms(TOOLS_START()), pw: '', pw2: '' };
        S.E.orig = this.snapshot(S.E); S.tab = 'profile';
      }
    } else {
      const u = S.users.find(x => String(x.id) === String(id));
      if (!u) { el.innerHTML = `<div class="card empty-state"><h3>User not found</h3><p>It may have been deleted.</p><a class="btn" href="#/users">${icon('users')}All users</a></div>`; return; }
      if (!S.E || String(S.E.id) !== String(u.id) || !S.dirty) {
        S.E = { isNew: false, id: u.id, username: u.username, full_name: u.full_name || '', job_title: u.job_title || '', email: u.email || '', phone: u.phone || '',
          notes: u.notes || '', is_admin: Perms.isAdmin(u), is_active: u.is_active !== false, perms: sortPerms(clone(Perms.isAdmin(u) ? {} : Perms.of(u))), pw: '', pw2: '', src: u };
        S.E.orig = this.snapshot(S.E);
        if (!['access', 'profile', 'security', 'activity'].includes(S.tab) || S.lastEdit !== u.id) S.tab = 'access';
        S.lastEdit = u.id;
      }
    }
    this.render();
  },
  snapshot(E) { return JSON.stringify({ n: E.full_name, j: E.job_title, e: E.email, p: E.phone, no: E.notes, a: E.is_admin, s: E.is_active, pm: sortPerms(E.perms), pw: E.pw, u: E.username }); },
  touch() { S.dirty = this.snapshot(S.E) !== S.E.orig; const bar = $('#edBar'); if (bar) { bar.classList.toggle('dirty', S.dirty); $('#edState').textContent = S.dirty ? 'Unsaved changes' : (S.E.isNew ? 'New user' : 'No changes'); } },
  render() {
    const E = S.E, el = this.el, u = E.src || {};
    const self = !E.isNew && E.id === S.me.id;
    const tabs = [['access', 'Access', 'shield'], ['profile', 'Profile', 'user'], ['security', 'Security', 'lock']].concat(E.isNew ? [] : [['activity', 'Activity', 'history']]);
    el.innerHTML = `
      <div class="us-ed-head card">
        ${avatarHtml(E.isNew ? { full_name: E.full_name || '+' } : u, 'us-av lg')}
        <div class="us-ed-id"><h2>${U.esc(E.full_name || (E.isNew ? 'New user' : E.username))}</h2>
          <p>${E.isNew ? 'Create a sign-in and choose what this person can do' : `@${U.esc(E.username)}${E.job_title ? ' · ' + U.esc(E.job_title) : ''} · last sign-in ${U.esc(ago(u.last_login_at))}`}</p>
          ${E.isNew ? '' : `<div class="flags">${statusChips(u)}${u.perms_custom === false && !E.is_admin ? chip('Access from v19 settings', 'amber') : ''}</div>`}</div>
        <div class="us-ed-mods">${MODS.map(m => { const s = modSummary(Object.assign({}, u, { role: E.is_admin ? 'admin' : 'agent', is_admin: E.is_admin, perms: E.perms }), m.id); return `<div>${Shell.appIcon(Object.assign({ color2: m.color }, m), 'sm')}<span><small>${U.esc(m.name)}</small>${chip(s.text, s.tone)}</span></div>`; }).join('')}</div>
      </div>
      <div class="us-tabs" role="tablist">${tabs.map(([k, l, ic]) => `<button role="tab" class="${S.tab === k ? 'on' : ''}" data-tab="${k}">${icon(ic)}${l}</button>`).join('')}</div>
      <div id="edBody"></div>
      <div class="us-edbar" id="edBar">
        <span class="us-edstate"><i></i><span id="edState"></span></span>
        <span class="muted small">Ctrl+S saves</span>
        <a class="btn" href="#/users">Cancel</a>
        <button class="btn btn-primary" id="edSave">${icon('check')}${E.isNew ? 'Create user' : 'Save changes'}</button>
      </div>`;
    $$('[data-tab]', el).forEach(b => b.addEventListener('click', () => { this.readInputs(); S.tab = b.dataset.tab; this.render(); }));
    $('#edSave', el).addEventListener('click', () => this.save());
    this['tab_' + S.tab]($('#edBody', el), self);
    this.touch();
  },

  /* ---- Access tab ---- */
  tab_access(box, self) {
    const E = S.E;
    const others = S.users.filter(x => x.id !== E.id);
    box.innerHTML = `
      <div class="card us-admin-row ${E.is_admin ? 'on' : ''}">
        <span class="us-admin-ico">${icon('shield')}</span>
        <div><b>Administrator</b><small>Full access to every module, all settings and Users &amp; access. ${self ? 'You cannot remove your own administrator rights.' : ''}</small></div>
        <label class="switch"><input type="checkbox" id="edAdmin" ${E.is_admin ? 'checked' : ''} ${self ? 'disabled' : ''}><i></i></label>
      </div>
      <div class="us-acc-tools ${E.is_admin ? 'pg-off' : ''}">
        <label class="field us-inline"><span>Start from a role</span><select class="select" id="edTpl" ${E.is_admin ? 'disabled' : ''}><option value="">Choose…</option>${TEMPLATES.map(t => `<option value="${t.id}">${U.esc(t.label)}</option>`).join('')}</select></label>
        <label class="field us-inline"><span>Copy access from</span><select class="select" id="edCopy" ${E.is_admin ? 'disabled' : ''}><option value="">Choose a user…</option>${others.map(x => `<option value="${x.id}">${U.esc(x.full_name || x.username)}${Perms.isAdmin(x) ? ' (administrator)' : ''}</option>`).join('')}</select></label>
        <span class="spacer"></span>
        <button class="btn btn-sm btn-ghost" id="edClear" ${E.is_admin ? 'disabled' : ''}>${icon('x')}Clear all</button>
      </div>
      ${E.is_admin ? `<div class="notice">${icon('info')}<span>Administrators can do everything, so the ticks below don’t apply. Turn Administrator off to choose exactly what this user can do.</span></div>` : ''}
      <div id="edGrids" class="${E.is_admin ? 'pg-off' : ''}">${MODS.map(m => this.grid(m)).join('')}</div>`;
    $('#edAdmin', box).addEventListener('change', e => { E.is_admin = e.target.checked; this.render(); });
    $('#edTpl', box).addEventListener('change', e => { const t = TEMPLATES.find(x => x.id === e.target.value); if (!t) return; E.perms = sortPerms(t.build()); this.render(); Toast.ok('Role applied', 'Adjust the ticks if needed, then save.'); });
    $('#edCopy', box).addEventListener('change', e => { const x = S.users.find(y => String(y.id) === e.target.value); if (!x) return; E.perms = sortPerms(clone(Perms.of(x))); this.render(); Toast.ok(`Access copied from ${x.full_name || x.username}`, 'Adjust if needed, then save.'); });
    $('#edClear', box).addEventListener('click', () => { E.perms = {}; this.render(); });
    if (!E.is_admin) $('#edGrids', box).addEventListener('click', e => this.gridClick(e));
  },
  grid(m) {
    const E = S.E, p = E.perms, pre = presetOf(p, m.id);
    const colActs = ACTS.filter(a => m.areas.some(x => x[3].includes(a)));
    const n = m.areas.filter(a => (p[a[0]] || []).length).length;
    return `<div class="pg" data-mod="${m.id}">
      <div class="pg-head">${Shell.appIcon(Object.assign({ color2: m.color }, m))}<div><h4>${U.esc(m.name)}</h4><small>${n ? `${n} of ${m.areas.length} areas` : 'No access'}</small></div>
        <div class="pg-presets" role="group" aria-label="${U.esc(m.name)} presets">${Object.keys(Preset).map(k => `<button type="button" class="${pre === k ? 'on' : ''}" data-preset="${k}">${PRESET_LABEL[k]}</button>`).join('')}</div></div>
      <table><thead><tr><th>Area</th>${colActs.map(a => `<th><button type="button" data-col="${a}" title="Tick / untick “${ACT_LABEL[a]}” for every area">${ACT_LABEL[a]}</button></th>`).join('')}<th></th></tr></thead>
      <tbody>${m.areas.map(a => `<tr><td><b>${U.esc(a[1])}</b><small>${U.esc(a[2])}</small></td>${colActs.map(x => a[3].includes(x)
          ? `<td><button type="button" class="pg-cb ${(p[a[0]] || []).includes(x) ? 'on' : ''} ${x === 'delete' ? 'danger' : ''}" data-area="${a[0]}" data-act="${x}" aria-pressed="${(p[a[0]] || []).includes(x)}" title="${U.esc(a[1])} · ${ACT_LABEL[x]}: ${ACT_HELP[x]}">${icon('check')}</button></td>`
          : '<td><span class="pg-na">·</span></td>').join('')}<td><button type="button" class="pg-rowall" data-row="${a[0]}">${a[3].every(x => (p[a[0]] || []).includes(x)) ? 'None' : 'All'}</button></td></tr>`).join('')}</tbody></table></div>`;
  },
  gridClick(e) {
    const E = S.E, p = E.perms;
    const set = (area, acts) => { const v = ACTS.filter(x => acts.includes(x) && AREA[area].acts.includes(x)); if (v.length && AREA[area].acts.includes('view') && !v.includes('view')) v.unshift('view'); if (v.length) p[area] = v; else delete p[area]; };
    const cb = e.target.closest('.pg-cb');
    const pg = e.target.closest('.pg'); if (!pg) return;
    const mod = MODS.find(m => m.id === pg.dataset.mod);
    if (cb) {
      const { area, act } = cb.dataset, cur = p[area] || [];
      if (cur.includes(act)) set(area, act === 'view' ? [] : cur.filter(x => x !== act)); else set(area, cur.concat(act));
    } else if (e.target.closest('[data-row]')) {
      const area = e.target.closest('[data-row]').dataset.row;
      set(area, AREA[area].acts.every(x => (p[area] || []).includes(x)) ? [] : AREA[area].acts);
    } else if (e.target.closest('[data-col]')) {
      const act = e.target.closest('[data-col]').dataset.col;
      const areas = mod.areas.filter(a => a[3].includes(act)).map(a => a[0]);
      const allOn = areas.every(a => (p[a] || []).includes(act));
      areas.forEach(a => set(a, allOn ? (act === 'view' ? [] : (p[a] || []).filter(x => x !== act)) : (p[a] || []).concat(act)));
    } else if (e.target.closest('[data-preset]')) {
      applyPreset(p, mod.id, e.target.closest('[data-preset]').dataset.preset);
    } else return;
    E.perms = sortPerms(p);
    pg.outerHTML = this.grid(mod);
    // refresh the summary chips in the header
    const head = $('.us-ed-mods', this.el);
    if (head) head.innerHTML = MODS.map(m => { const s = modSummary({ role: 'agent', perms: E.perms }, m.id); return `<div>${Shell.appIcon(Object.assign({ color2: m.color }, m), 'sm')}<span><small>${U.esc(m.name)}</small>${chip(s.text, s.tone)}</span></div>`; }).join('');
    this.touch();
  },

  /* ---- Profile tab ---- */
  tab_profile(box) {
    const E = S.E;
    const f = (id, label, val, extra) => `<label class="field"><span>${label}</span><input class="input" id="${id}" value="${U.esc(val || '')}" ${extra || ''}></label>`;
    box.innerHTML = `<div class="card"><div class="card-body us-form">
      ${f('edName', 'Full name *', E.full_name, 'maxlength="60" placeholder="e.g. Imran Khan"')}
      ${f('edUser', 'User ID * <small class="muted">(used to sign in)</small>', E.username, `maxlength="40" autocomplete="off" spellcheck="false" placeholder="e.g. imran" ${E.isNew ? '' : 'readonly'}`)}
      ${f('edJob', 'Job title', E.job_title, 'maxlength="120" placeholder="e.g. Accounts, Fleet coordinator"')}
      ${f('edEmail', 'Email', E.email, 'maxlength="120" inputmode="email" placeholder="name@pcr.ae"')}
      ${f('edPhone', 'Phone', E.phone, 'maxlength="40" inputmode="tel" placeholder="+971 5x xxx xxxx"')}
      <label class="field us-full"><span>Notes <small class="muted">(only administrators see this)</small></span><textarea class="input" id="edNotes" maxlength="1000" rows="3">${U.esc(E.notes)}</textarea></label>
      ${E.isNew ? `<div class="us-full us-pwrow">
        <label class="field"><span>Password *</span><input class="input mono" type="text" id="edPw" value="${U.esc(E.pw)}" autocomplete="new-password" maxlength="72" placeholder="At least 8 characters"></label>
        <button class="btn btn-sm" type="button" id="edGen">${icon('wand')}Generate</button>
        <div class="us-meter" id="edMeter"><i></i><span></span></div></div>
        <p class="us-full small muted">Share the user ID and password with the person securely. They can change it in My account → Password.</p>` : ''}
    </div></div>`;
    $$('input,textarea', box).forEach(i => i.addEventListener('input', () => { this.readInputs(); this.touch(); if (i.id === 'edPw') meter($('#edMeter', box), i.value); }));
    const g = $('#edGen', box); if (g) g.addEventListener('click', () => { const pw = genPassword(); $('#edPw', box).value = pw; this.readInputs(); meter($('#edMeter', box), pw); this.touch(); });
    if (E.isNew && E.pw) meter($('#edMeter', box), E.pw);
    if (E.isNew) setTimeout(() => $('#edName', box).focus(), 50);
  },
  readInputs() {
    const E = S.E, v = id => { const x = $('#' + id); return x ? x.value : null; };
    [['edName', 'full_name'], ['edJob', 'job_title'], ['edEmail', 'email'], ['edPhone', 'phone'], ['edNotes', 'notes'], ['edPw', 'pw'], ['edPw2', 'pw2']].forEach(([id, k]) => { const x = v(id); if (x != null) E[k] = x; });
    if (E.isNew) { const x = v('edUser'); if (x != null) E.username = x.trim().toLowerCase(); }
  },

  /* ---- Security tab ---- */
  tab_security(box, self) {
    const E = S.E, u = E.src || {};
    if (E.isNew) {
      box.innerHTML = `<div class="card"><div class="card-body us-form">
        <label class="field"><span>Status</span><span class="us-switchrow"><label class="switch"><input type="checkbox" id="edActive" ${E.is_active ? 'checked' : ''}><i></i></label>${E.is_active ? 'Active: can sign in' : 'Disabled: cannot sign in'}</span></label>
        <p class="us-full small muted">The password is set on the Profile tab.</p></div></div>`;
      $('#edActive', box).addEventListener('change', e => { E.is_active = e.target.checked; this.render(); });
      return;
    }
    box.innerHTML = `
      <div class="us-two">
        <div class="card"><div class="card-head"><div><h3>Reset password</h3><p>Sets a new password. The user is signed out on every device.</p></div></div>
          <div class="card-body grid" style="gap:12px">
            <div class="us-pwrow"><label class="field"><span>New password</span><input class="input mono" type="text" id="edPw" value="${U.esc(E.pw)}" autocomplete="new-password" maxlength="72" placeholder="Leave empty to keep the current one"></label>
            <button class="btn btn-sm" type="button" id="edGen">${icon('wand')}Generate</button></div>
            <div class="us-meter" id="edMeter"><i></i><span></span></div>
            <p class="small muted">Saved with “Save changes”.</p>
          </div></div>
        <div class="card"><div class="card-head"><div><h3>Sign-in</h3><p>Status, lock and devices</p></div></div>
          <div class="card-body grid" style="gap:14px">
            <div class="us-switchrow"><label class="switch"><input type="checkbox" id="edActive" ${E.is_active ? 'checked' : ''} ${self ? 'disabled' : ''}><i></i></label><span><b>${E.is_active ? 'Active' : 'Disabled'}</b><small>${E.is_active ? 'Can sign in.' : 'Cannot sign in; history keeps their name.'}${self ? ' You cannot disable yourself.' : ''}</small></span></div>
            <div class="us-kv">
              <div><span>Last sign-in</span><b>${U.esc(when(u.last_login_at))}</b></div>
              <div><span>Signed in now</span><b>${u.sessions ? U.plural(u.sessions, 'device') + (u.last_active_at ? ' · active ' + ago(u.last_active_at) : '') : 'No'}</b></div>
              <div><span>Created</span><b>${U.esc(when(u.created_at))}</b></div>
              <div><span>Access last changed</span><b>${u.perms_updated_at ? U.esc(when(u.perms_updated_at)) + ' by ' + U.esc(u.perms_updated_by || '') : '—'}</b></div>
              ${u.failed_attempts ? `<div><span>Failed sign-ins</span><b>${u.failed_attempts}</b></div>` : ''}
            </div>
            <div class="btn-group">
              ${u.locked_until ? `<button class="btn btn-sm" id="edUnlock">${icon('unlock')}Unlock (locked until ${U.esc(U.fmtTS(u.locked_until))})</button>` : ''}
              ${u.sessions && !self ? `<button class="btn btn-sm" id="edEnd">${icon('logout')}Sign out everywhere</button>` : ''}
            </div>
          </div></div>
      </div>
      ${self ? '' : `<div class="card us-danger"><div><b>Delete this user</b><small>Removes the sign-in permanently. Entries they made keep their user ID. Disabling is usually better.</small></div><button class="btn btn-danger btn-sm" id="edDelete">${icon('trash')}Delete user</button></div>`}`;
    const pw = $('#edPw', box);
    pw.addEventListener('input', () => { this.readInputs(); meter($('#edMeter', box), pw.value); this.touch(); });
    $('#edGen', box).addEventListener('click', () => { pw.value = genPassword(); this.readInputs(); meter($('#edMeter', box), pw.value); this.touch(); });
    if (E.pw) meter($('#edMeter', box), E.pw);
    $('#edActive', box).addEventListener('change', e => { E.is_active = e.target.checked; this.render(); });
    const un = $('#edUnlock', box); if (un) un.addEventListener('click', () => this.quick({ unlock: true }, 'Unlocked', 'They can sign in again.'));
    const en = $('#edEnd', box); if (en) en.addEventListener('click', async () => {
      if (!(await Modal.confirm('Sign this user out everywhere?', 'Every browser and device where they are signed in is signed out now.', 'Sign out everywhere'))) return;
      try { const r = await API.call('prs_end_sessions', { p_id: E.id }); Toast.ok('Signed out', U.plural(r.ended || 0, 'session') + ' ended'); await App.load(); this.open(this.el, E.id); }
      catch (err) { Toast.err('Could not sign out', err.message); }
    });
    const del = $('#edDelete', box); if (del) del.addEventListener('click', () => this.remove());
  },

  /* ---- Activity tab ---- */
  async tab_activity(box) {
    box.innerHTML = `<div class="card" style="padding:14px">${PCR.Skel.lines([16, 16, 16, 16])}</div>`;
    try {
      const rows = await API.call('prs_activity', { p_username: S.E.username, p_limit: 300 });
      box.innerHTML = '<div id="edAct"></div>';
      const t = new DataTable($('#edAct', box), { columns: activityCols().filter(c => c.key !== 'user'), rowKey: a => a.id, title: `Activity · ${S.E.username}`, exportName: `activity_${S.E.username}`, pageSize: 25, totals: false, sort: { key: 'at', dir: 'desc' } });
      t.setRows(rows || []);
    } catch (e) { box.innerHTML = `<div class="notice rose">${icon('alert')}<span>${U.esc(e.message)}</span></div>`; }
  },

  /* ---- actions ---- */
  async quick(data, title, sub) {
    const id = S.E.id;
    try { await API.call('prs_save_user', { p_id: id, p_data: data }); Toast.ok(title, sub); await App.load(); S.dirty = false; S.E = null; this.open(this.el, String(id)); }
    catch (e) { Toast.err('Not saved', e.message); }
  },
  async save() {
    this.readInputs();
    const E = S.E;
    const name = U.clean(E.full_name);
    if (!name) { S.tab = 'profile'; this.render(); return Toast.warn('Enter the user’s full name.'); }
    if (E.isNew && !/^[a-z0-9._-]{3,40}$/.test(E.username)) { S.tab = 'profile'; this.render(); return Toast.warn('User ID: 3–40 letters, numbers, dots, dashes or underscores (no spaces).'); }
    if (E.isNew && E.pw.length < 8) { S.tab = 'profile'; this.render(); return Toast.warn('The password must be at least 8 characters.'); }
    if (!E.isNew && E.pw && E.pw.length < 8) return Toast.warn('The new password must be at least 8 characters.');
    if (E.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(E.email.trim())) { S.tab = 'profile'; this.render(); return Toast.warn('The email address looks wrong.'); }
    if (!E.is_admin && !Object.keys(E.perms).length) {
      if (!(await Modal.confirm('No access selected', 'This user can sign in but will not see any module. Save anyway?', 'Save anyway'))) return;
    }
    const data = { name, job_title: E.job_title.trim(), email: E.email.trim(), phone: E.phone.trim(), notes: E.notes.trim(), is_admin: E.is_admin, is_active: E.is_active };
    if (!E.is_admin) data.perms = sortPerms(E.perms);
    if (E.isNew) { data.username = E.username; data.password = E.pw; } else if (E.pw) data.new_password = E.pw;
    if (!E.isNew && E.src && Perms.isAdmin(E.src) && !E.is_admin && !(await Modal.confirm('Remove administrator rights?', `${U.esc(name)} will only have the access ticked on the Access tab.`, 'Remove rights', true))) return;
    const btn = $('#edSave'); btn.disabled = true;
    try {
      const r = await API.call('prs_save_user', { p_id: E.isNew ? null : E.id, p_data: data });
      Toast.ok(E.isNew ? `User “${name}” created` : `“${name}” saved`, E.isNew ? `User ID: ${E.username}. Share the password securely.` : (E.pw ? 'Password reset · user signed out everywhere' : 'Changes apply immediately'));
      S.dirty = false;
      if (r && r.id === S.me.id) Shell.setUser({ full_name: r.full_name, job_title: r.job_title });
      await App.load();
      S.E = null;
      if (E.isNew) { location.hash = '#/user/' + r.id; } else this.open(this.el, String(E.id));
    } catch (e) { Toast.err('Not saved', e.message); }
    finally { const b = $('#edSave'); if (b) b.disabled = false; }
  },
  async remove() {
    const E = S.E;
    if (!(await Modal.confirm(`Delete “${U.esc(E.full_name || E.username)}”?`, 'The sign-in is removed permanently. Entries they made keep their user ID. <b>Disabling</b> the user is usually the better choice.', 'Delete user', true))) return;
    try { await API.call('prs_delete_user', { p_id: E.id }); S.dirty = false; S.E = null; Toast.ok('User deleted'); await App.load(); location.hash = '#/users'; }
    catch (e) { Toast.err('Not deleted', e.message); }
  }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.boot()); else App.boot();
})();
