'use strict';

/* =========================================================
   App — الراوتر والتنقل
   ========================================================= */
const App = (function () {
  const ROUTES = [
    ['/', 'home'],
    ['/products', 'products'],
    ['/products/new', 'productNew'],
    ['/products/:id/edit', 'productEdit'],
    ['/products/:id', 'productDetail'],
    ['/stock', 'stock'],
    ['/suppliers', 'suppliers'],
    ['/suppliers/new', 'supplierNew'],
    ['/suppliers/:id/edit', 'supplierEdit'],
    ['/suppliers/:id', 'supplierDetail'],
    ['/customers', 'customers'],
    ['/customers/new', 'customerNew'],
    ['/customers/:id/edit', 'customerEdit'],
    ['/customers/:id', 'customerDetail'],
    ['/purchases', 'purchases'],
    ['/purchases/new', 'purchaseNew'],
    ['/purchases/:id/edit', 'purchaseNew'],
    ['/purchases/:id', 'purchaseDetail'],
    ['/orders', 'orders'],
    ['/orders/new', 'orderNew'],
    ['/orders/:id/edit', 'orderEdit'],
    ['/orders/:id', 'orderDetail'],
    ['/invoices/:id', 'invoiceDetail'],
    ['/payments', 'payments'],
    ['/payments/new', 'paymentNew'],
    ['/accounts/:id', 'accountDetail'],
    ['/reports', 'reports'],
    ['/settings', 'settings'],
    /* المرحلة الثانية */
    ['/production', 'production'],
    ['/production/new', 'productionNew'],
    ['/production/:id/edit', 'productionNew'],
    ['/production/:id', 'productionDetail'],
    ['/stages', 'stages'],
    ['/workers', 'workers'],
    ['/workers/new', 'workerNew'],
    ['/workers/:id/edit', 'workerNew'],
    ['/workers/:id', 'workerDetail'],
    ['/payroll', 'payroll'],
    ['/consumables', 'consumables'],
    ['/expenses', 'expenses'],
    ['/assets', 'assets'],
    ['/prod-reports', 'prodReports'],
    ['/admin', 'admin']
  ];

  /* الصلاحية المطلوبة لكل شاشة (الشاشات اللي مش مذكورة مفتوحة للكل) */
  const VIEW_PERM = {
    production: 'prod.view', productionNew: 'prod.edit', productionDetail: 'prod.view',
    stages: 'prod.view',
    workers: 'work.view', workerNew: 'work.edit', workerDetail: 'work.view',
    payroll: 'payroll.view',
    consumables: 'fin.view', expenses: 'fin.view', assets: 'fin.view',
    prodReports: 'report.view', admin: 'admin',
    reports: 'cost.view', payments: 'fin.view', paymentNew: 'fin.view', accountDetail: 'fin.view'
  };

  const DRAWER = [
    { path: '/', label: 'الرئيسية', icon: 'home' },
    { path: '/production', label: 'الإنتاج', icon: 'layers', perm: 'prod.view' },
    { path: '/stages', label: 'مراحل الإنتاج', icon: 'swap', perm: 'prod.view' },
    { path: '/workers', label: 'العمال', icon: 'users', perm: 'work.view' },
    { path: '/payroll', label: 'الرواتب والسلف', icon: 'wallet', perm: 'payroll.view' },
    { path: '/consumables', label: 'المستهلكات', icon: 'box', perm: 'fin.view' },
    { path: '/expenses', label: 'المصروفات', icon: 'wallet', perm: 'fin.view' },
    { path: '/assets', label: 'الأصول', icon: 'bank', perm: 'fin.view' },
    { path: '/prod-reports', label: 'تقارير الإنتاج', icon: 'chart', perm: 'report.view' },
    { path: '/products', label: 'المنتجات', icon: 'box' },
    { path: '/stock', label: 'المخزن', icon: 'layers' },
    { path: '/purchases', label: 'المشتريات', icon: 'cart' },
    { path: '/suppliers', label: 'الموردين', icon: 'truck' },
    { path: '/customers', label: 'العملاء', icon: 'users' },
    { path: '/orders', label: 'أوامر البيع', icon: 'file' },
    { path: '/payments', label: 'الدفعات والخزنة', icon: 'wallet', perm: 'fin.view' },
    { path: '/reports', label: 'التقارير', icon: 'chart', perm: 'cost.view' },
    { path: '/settings', label: 'الإعدادات', icon: 'settings' },
    { path: '/admin', label: 'الإدارة والصلاحيات', icon: 'alert', perm: 'admin' }
  ];

  const TABS = [
    { path: '/', label: 'الرئيسية', icon: 'home' },
    { path: '/production', label: 'الإنتاج', icon: 'layers', perm: 'prod.view' },
    { path: '/workers', label: 'العمال', icon: 'users', perm: 'work.view' },
    { path: '/orders', label: 'الأوامر', icon: 'file' },
    { path: '/prod-reports', label: 'التقارير', icon: 'chart', perm: 'report.view' }
  ];

  let current = { path: '/', query: {} };

  function parse() {
    const raw = (location.hash || '').replace(/^#/, '') || '/';
    const qi = raw.indexOf('?');
    const path = qi >= 0 ? raw.slice(0, qi) : raw;
    const qs = qi >= 0 ? raw.slice(qi + 1) : '';
    const query = {};
    qs.split('&').filter(Boolean).forEach(function (pair) {
      const i = pair.indexOf('=');
      const k = i >= 0 ? pair.slice(0, i) : pair;
      const v = i >= 0 ? pair.slice(i + 1) : '';
      query[decodeURIComponent(k)] = decodeURIComponent(v);
    });
    return { path: path || '/', query: query };
  }

  function match(path) {
    const segs = path.split('/').filter(Boolean);
    for (const r of ROUTES) {
      const parts = r[0].split('/').filter(Boolean);
      if (parts.length !== segs.length) continue;
      const params = {};
      let ok = true;
      for (let i = 0; i < parts.length; i++) {
        if (parts[i].charAt(0) === ':') params[parts[i].slice(1)] = decodeURIComponent(segs[i]);
        else if (parts[i] !== segs[i]) { ok = false; break; }
      }
      if (ok) return { view: r[1], params: params };
    }
    return null;
  }

  function go(path) {
    if (('#' + path) === location.hash) { render(); return; }
    location.hash = '#' + path;
  }

  function refresh() { render(true); }

  function setHeader(viewKey, path) {
    const titleEl = document.getElementById('pageTitle');
    const brand = document.getElementById('brand');
    const backBtn = document.getElementById('backBtn');
    const isHome = path === '/';
    if (isHome) {
      brand.hidden = false;
      titleEl.hidden = true;
      backBtn.hidden = true;
    } else {
      brand.hidden = true;
      titleEl.hidden = false;
      titleEl.textContent = (Views[viewKey] && Views[viewKey].title) || 'GHONEIM METAL';
      backBtn.hidden = false;
    }
  }

  function paintNav(path) {
    document.querySelectorAll('#tabbar a, #drawerNav a').forEach(function (a) {
      const p = a.getAttribute('data-path');
      const active = p === '/' ? path === '/' : (path === p || path.indexOf(p + '/') === 0);
      a.classList.toggle('active', active);
    });
  }

  async function render(force) {
    const r = parse();
    current = r;
    const m = match(r.path);
    const el = document.getElementById('view');
    if (!m) {
      setHeader('home', '/404');
      el.innerHTML = '<div class="card">' + UI.empty('alert', 'الصفحة غير موجودة',
        '<button class="btn primary sm" id="goHome">الرئيسية</button>') + '</div>';
      document.getElementById('goHome').onclick = function () { go('/'); };
      return;
    }
    const need = VIEW_PERM[m.view];
    if (need && !Perm.can(need)) {
      setHeader(m.view, r.path);
      paintNav(r.path);
      el.innerHTML = '<div class="card">' + UI.empty('alert',
        'مالكش صلاحية: ' + (PERM_LABEL[need] || need) + ' — كلّم المالك لو محتاجها.',
        '<button class="btn ghost sm" id="goHome">الرئيسية</button>') + '</div>';
      document.getElementById('goHome').onclick = function () { go('/'); };
      return;
    }
    const view = Views[m.view];
    setHeader(m.view, r.path);
    paintNav(r.path);
    try {
      el.innerHTML = '<div class="center" style="padding:40px 0;color:#8A95A2">جارٍ التحميل…</div>';
      window.scrollTo(0, 0);
      await view.render(el, { id: m.params.id, params: m.params, query: r.query });
    } catch (err) {
      console.error(err);
      el.innerHTML = '<div class="card"><div class="form-err">حصل خطأ: ' + U.esc(err && err.message ? err.message : 'غير معروف') +
        '</div><button class="btn ghost sm" onclick="App.refresh()">إعادة المحاولة</button></div>';
    }
  }

  function buildNav() {
    const tabs = TABS.filter(function (t) { return !t.perm || Perm.can(t.perm); });
    document.getElementById('tabbar').innerHTML = tabs.map(function (t) {
      return '<a href="#' + t.path + '" data-path="' + t.path + '">' + I.icon(t.icon) + '<span>' + t.label + '</span></a>';
    }).join('');

    const items = DRAWER.filter(function (t) { return !t.perm || Perm.can(t.perm); });
    document.getElementById('drawerNav').innerHTML = items.map(function (t) {
      return '<a href="#' + t.path + '" data-path="' + t.path + '">' + I.icon(t.icon) + '<span>' + t.label + '</span></a>';
    }).join('');
    document.querySelectorAll('#drawerNav a').forEach(function (a) {
      a.addEventListener('click', closeDrawer);
    });

    const me = Perm.user();
    const dfoot = document.querySelector('.dfoot');
    if (dfoot && me) {
      dfoot.innerHTML = '<div style="margin-bottom:6px">المستخدم: <b>' + U.esc(me.name) + '</b> — ' +
        U.esc(ROLE_LABEL[me.role] || me.role) + '</div>' +
        (Perm.can('admin') ? '<a href="#/admin" style="color:#9FB3C8">تبديل المستخدم / الصلاحيات</a><br>' : '') +
        'البيانات محفوظة على هذا الجهاز فقط. اعمل نسخة احتياطية من الإعدادات.';
    }
  }

  function openDrawer() {
    document.getElementById('drawer').classList.add('show');
    const back = document.getElementById('drawerBack');
    back.hidden = false;
    requestAnimationFrame(function () { back.classList.add('show'); });
    document.getElementById('drawer').setAttribute('aria-hidden', 'false');
  }

  function closeDrawer() {
    document.getElementById('drawer').classList.remove('show');
    const back = document.getElementById('drawerBack');
    back.classList.remove('show');
    setTimeout(function () { back.hidden = true; }, 180);
    document.getElementById('drawer').setAttribute('aria-hidden', 'true');
  }

  function init() {
    UI.bindGlobal();

    document.getElementById('menuBtn').innerHTML = I.icon('menu');
    document.getElementById('backBtn').innerHTML = I.icon('back');

    document.getElementById('menuBtn').addEventListener('click', openDrawer);
    document.getElementById('drawerBack').addEventListener('click', closeDrawer);
    document.getElementById('backBtn').addEventListener('click', function () {
      if (history.length > 1) history.back();
      else go('/');
    });

    window.addEventListener('hashchange', function () { render(); });

    Perm.ensure().then(function () {
      buildNav();
      return Store.ensureBasics();
    }).then(function () {
      if (!location.hash) location.hash = '#/';
      render();
    }).catch(function (err) {
      document.getElementById('view').innerHTML = '<div class="card"><div class="form-err">مشكلة في فتح قاعدة البيانات: ' +
        U.esc(err && err.message ? err.message : '') + '</div></div>';
    });

    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  return { init, go, refresh, render, get current() { return current; } };
})();

document.addEventListener('DOMContentLoaded', function () { App.init(); });
