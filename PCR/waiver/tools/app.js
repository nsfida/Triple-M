/* =====================================================================
   PRS · Tools Box  (tools/app.js)
   The Tools Box module: opened from its icon on the home page like every other module. Shows the tools
   (same icons as before) and opens each one; the tools themselves live in assets/js/tools.js (window.PCRTools).
     #/            all tools
     #/link        Create Link (payment-link batch file)
     #/pdf         PDF Tools (JPG → PDF, PDF → JPG)
     #/parking     Parking Messages (a page — tools/parking.js)
     #/parkpatch   Parking Patch: parking as a Salik Trips Report for Caryaati (tools/parkpatch.js, tools/salik-xls.js)
     #/quote       Quotation (tools/quote.js)
     #/nrm         NRM Contracts (tools/nrm.js, tools/nrm/), #/nrm/records, #/nrm/contract/<id>
     #/returning   Returning Customers Report (tools/returning.js)
   ===================================================================== */
(function () {
'use strict';
const { API, U, $, $$, icon, Toast, Modal, Shell, Theme, ROOT, Exporter } = window.PCR;
const T = window.PCRTools;
let TL = T.list;   // the tools this user can use
const S = { me: null };

const App = {
  async boot() {
    Exporter.meta = () => ({ company: 'Premium Car Rentals', user: S.me ? S.me.username : '', brand: 'Tools Box' });
    const next = () => ROOT + '?next=' + encodeURIComponent('tools/' + location.hash);
    API.onExpired = () => { API.clearSession(); location.replace(ROOT + '?expired=1&next=' + encodeURIComponent('tools/' + location.hash)); };
    try { API.init(); } catch (e) { this.hideBoot(); return Toast.err(e.message); }
    const s = API.loadSession();
    if (!s || !s.token) { location.replace(next()); return; }
    S.me = await API.fastSession(() => location.replace(next()));
    if (!S.me) { API.clearSession(); location.replace(next()); return; }
    $('#app').hidden = false;
    await Shell.mount('tb', S.me);
    try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
    TL = T.forUser(S.me);
    this.render(); this.bind(); this.route();
    this.hideBoot();
  },
  hideBoot() { const b = $('#boot'); if (!b) return; b.classList.add('out'); setTimeout(() => b.remove(), 350); },
  render() {
    $('#tbCount').textContent = TL.length;
    $('#tbNav').innerHTML = TL.map(t => `<a href="#/${t.id}" data-view="${t.id}">${icon(t.icon || 'wrench')}<span>${U.esc(t.title)}</span></a>`).join('');
    $('#view-all').innerHTML = `<div class="tb-wrap">
        <div class="tb-intro">${icon('wrench')}<div><b>Quick utilities for the team</b><small>Contracts, reports, offers, messages and files in one place</small></div></div>
        ${TL.length ? '' : '<div class="card empty-state" style="margin-top:14px"><h3>No tool is open for you</h3><p>An administrator can allow them in Users &amp; Access.</p></div>'}<div class="hm-grid tb-grid" id="tbGrid">
          ${TL.map(t => `<a class="hm-app tb-tool" href="#/${t.id}" data-tool="${t.id}" data-keys="${U.esc(t.keys)}">
              <span class="hm-icon">${T.art(t.id)}</span><b>${U.esc(t.title)}</b><small>${U.esc(t.desc)}</small><span class="hm-open">Open ${icon('arrow-right')}</span></a>`).join('')}
        </div>
      </div>`;
  },
  bind() {
    window.addEventListener('hashchange', () => this.route());
    Theme.bindButton($('#themeBtn'));
    $('#sideCollapse').addEventListener('click', () => { const c = $('#app').classList.toggle('collapsed'); try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ } });
    $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('menu-open'));
    $('#nav').addEventListener('click', () => $('#app').classList.remove('menu-open'));
  },
  route() {
    const id = location.hash.replace(/^#\/?/, '').split('/')[0];
    const tool = TL.find(t => t.id === id);
    $$('#nav a[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === (tool ? tool.id : 'all')));
    $('#pageTitle').textContent = tool ? tool.title : 'Tools Box';
    $('#pageSub').textContent = tool ? tool.desc : 'Quick utilities — open a tool to start';
    Shell.title(tool ? tool.title : 'Tools Box');
    $('#view-all').classList.toggle('active', !tool || !tool.page); $('#view-tool').classList.toggle('active', !!(tool && tool.page));
    if (tool && tool.page) { if (!$('#modalWrap').hidden && this.open) Modal.close(); this.open = null; if (this.paged !== tool.id) { this.paged = tool.id; T.page(tool.id, $('#view-tool'), S.me); } return; }
    if (!tool) { if (!$('#modalWrap').hidden && this.open) Modal.close(); return; }
    if (this.open === tool.id && !$('#modalWrap').hidden) return;
    this.open = tool.id;
    T.open(tool.id, S.me, () => { this.open = null; if (location.hash.replace(/^#\/?/, '') === tool.id) history.replaceState(null, '', '#/'); this.route(); });
  }
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.boot()); else App.boot();
})();
