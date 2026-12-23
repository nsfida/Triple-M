/*
 * Collection Center page shell: sidebar, page title, theme, settings link,
 * loading screen and "no access" state. The workspace itself is app.js.
 */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var TITLES = {
    'cash-vault': ['Cash Vault', 'Cash position, staff balances and the daily denomination count'],
    expenses: ['Expenses', 'Excel-style expenses register · every change saves automatically'],
    received: ['Received', 'Incoming collections register · every change saves automatically'],
    reports: ['Reports', 'Collections, refunds, link payouts, cash book and expenses'],
    sources: ['All sources', 'PRS, Caryaati and typed receivings side by side'],
    refunds: ['Refunds', 'Deposit refunds: Caryaati report → bank refund file → customer email'],
    summary: ['Summary', 'Day by day, like the summary sheet: cash, collections, bank settlements and charges']
  };

  function setTitle() {
    var active = $('.nav .tab-button.active');
    var t = TITLES[active ? active.dataset.tab : 'cash-vault'] || TITLES['cash-vault'];
    var mode = $('[data-rp-mode].on');
    if (active && active.dataset.tab === 'reports' && mode && mode.dataset.rpMode === 'summary') t = TITLES.summary;
    $('#pageTitle').textContent = t[0];
    $('#pageSub').textContent = t[1];
    document.title = t[0] + ' · Collection Center · PRS';
  }

  function setThemeIcon() {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    var use = $('#themeBtn use');
    if (use) use.setAttribute('href', dark ? '#i-sun' : '#i-moon');
  }

  document.addEventListener('DOMContentLoaded', function () {
    try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
    $('#sideCollapse').addEventListener('click', function () {
      var c = $('#app').classList.toggle('collapsed');
      try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ }
    });
    $('#themeBtn').addEventListener('click', function () {
      var t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', t);
      try { localStorage.setItem('dw_theme', t); } catch (e) { /* */ }
      setThemeIcon();
    });
    setThemeIcon();
    var menuBtn = $('#menuBtn');
    if (menuBtn) menuBtn.addEventListener('click', function () { $('#app').classList.toggle('nav-open'); });
    $('#nav').addEventListener('click', function (e) {
      if (e.target.closest('.tab-button')) { $('#app').classList.remove('nav-open'); }
    });
    $('#navSettings').addEventListener('click', function (e) {
      e.preventDefault();
      var item = $('#userMenu [data-open="home"]');
      if (item) item.click();
    });
    new MutationObserver(setTitle).observe($('#nav'), { subtree: true, attributes: true, attributeFilter: ['class'] });
    setTitle();
  });

  function hideBoot() {
    var b = $('#boot');
    if (!b) return;
    b.classList.add('out');
    setTimeout(function () { b.remove(); }, 350);
  }

  document.addEventListener('cc:ready', function (e) {
    var user = (e.detail && e.detail.user) || {};
    var p = (e.detail && e.detail.permissions) || {};
    var any = ['cash_vault', 'expenses', 'received'].some(function (k) { return p[k] === 'view' || p[k] === 'edit'; });
    // Shared PRS shell: app switcher (sidebar header) + user menu (sidebar footer)
    if (window.PCR && PCR.Shell) {
      PCR.Shell.mount('cc', null, { onSignOut: function () { document.dispatchEvent(new CustomEvent('cc:signout')); } });
    }
    if (!any) {
      $('#appScreen').hidden = true;
      $('#ccNoAccess').hidden = false;
      document.querySelectorAll('.nav .tab-button').forEach(function (a) { a.classList.add('hidden'); });
      $('#pageTitle').textContent = 'Collection Center';
      $('#pageSub').textContent = 'No access yet';
    }
    hideBoot();
    var wanted = (location.hash || '').replace('#', '');
    // Users moved to the shared PRS Users & Access page (old links keep working)
    if (wanted === 'users') { location.replace('../users/#/users'); return; }
    if (wanted === 'settings') {
      setTimeout(function () {
        var item = document.querySelector('#userMenu [data-open="home"]');
        if (item) item.click();
      }, 50);
    }
  });

  document.addEventListener('cc:error', function (e) {
    hideBoot();
    var box = $('#ccNoAccess');
    box.hidden = false;
    $('#appScreen').hidden = true;
    box.querySelector('h2').textContent = 'The Collection Center could not be opened';
    box.querySelector('p').textContent = (e.detail && e.detail.message) || 'Please refresh the page.';
  });
})();
