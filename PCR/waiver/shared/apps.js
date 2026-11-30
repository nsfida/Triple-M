/*
 * Premium Car Rentals workspace — app registry (shared by every module).
 *
 * The home page tiles and the "Apps" group in every sidebar are built from
 * this list. To add a new section/module later:
 *   1. add an entry here (id, names, link, icon, who may open it),
 *   2. give it its own page (like collection.html) that loads this file,
 *   3. add its permission to the user (SQL) and to `access` below.
 * Sign-in, users, theme (light/dark) and styling are already shared.
 */
(function (global) {
  'use strict';

  // One shape for the signed-in user, whichever module loaded it.
  function norm(u) {
    u = u || {};
    var admin = u.role === 'admin' || u.role === 'owner';
    var cc = u.cc || u.permissions || null;
    var dwRole = u.dw_role || (u.role && u.role !== 'owner' && u.role !== 'alternate' ? u.role : null);
    return {
      admin: admin,
      dw: admin || (u.dw_role ? u.dw_role !== 'none' : u.dw_access !== false),
      dwRole: admin ? 'admin' : (dwRole || 'none'),
      cc: cc,
      ccAny: admin || !cc || ['cash_vault', 'expenses', 'received'].some(function (k) { return cc[k] === 'view' || cc[k] === 'edit'; })
    };
  }

  var APPS = [
    {
      id: 'dw', name: 'Deposit Waiver', full: 'Deposit Waiver Control Center',
      desc: 'Waivers, collections, Cardoo claims, matching & account',
      href: 'index.html#/dashboard', icon: 'shield', art: 'dw',
      keys: 'deposit waiver cardoo claims collections contracts bookings matching dashboard reconciliation profitability',
      access: function (n) { return n.dw; }
    },
    {
      id: 'cc', name: 'Collection Center', full: 'Collection Center',
      desc: 'Cash Vault, Expenses, Received, daily reconciliation & reports',
      href: 'collection.html', icon: 'cash', art: 'cc',
      keys: 'collection center cash vault expenses received reports refunds reconciliation staff balance rta',
      access: function (n) { return n.ccAny; }
    }
    // Future modules go here, e.g.
    // { id: 'fleet', name: 'Fleet', full: 'Fleet & Maintenance', desc: '…', href: 'fleet.html', icon: 'car', art: 'fleet', keys: '…', access: function (n) { return n.admin || n.fleet; } }
  ];

  global.PCR = {
    HOME: 'index.html#/home',
    apps: APPS,
    norm: norm,
    appsFor: function (user) { var n = norm(user); return APPS.filter(function (a) { return a.access(n); }); },
    canOpen: function (id, user) { var a = APPS.find(function (x) { return x.id === id; }); return !!a && a.access(norm(user)); },
    // Sidebar "Apps" links (Home + every other module the user may open)
    navHtml: function (currentId, user) {
      var link = function (href, icon, label, attrs) {
        return '<a href="' + href + '" class="nav-app" ' + (attrs || '') + '><svg viewBox="0 0 24 24"><use href="#i-' + icon + '"/></svg><span>' + label + '</span></a>';
      };
      var home = currentId === 'dw' ? '#/home' : this.HOME;
      return '<div class="nav-group">Apps</div>' + link(home, 'home', 'Home', 'data-view="home"') +
        this.appsFor(user).filter(function (a) { return a.id !== currentId; })
          .map(function (a) { return link(a.href, a.icon, a.name, 'data-app="' + a.id + '"'); }).join('');
    }
  };
})(window);
