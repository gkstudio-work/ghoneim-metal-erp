'use strict';

/* =========================================================
   Views — الإدارة: المستخدمون والصلاحيات وسجل الحركة
   ========================================================= */
Views.admin = {
  title: 'الإدارة',
  async render(el, params) {
    if (!Perm.can('admin')) { el.innerHTML = noPerm('admin'); bindGo(el); return; }
    const D2 = await P2.load(true);
    const users = await Perm.list();
    const me = Perm.user();
    const tab = params.query.tab || 'users';

    let html = UI.pageHeader('الإدارة', 'المستخدمون والصلاحيات وسجل الحركة', '');

    html += '<div class="card note">التطبيق شغال من غير سيرفر ومن غير تسجيل دخول. الأدوار والصلاحيات بتتنفّذ جوه المتصفح — يعني بتمنع الاستخدام بالغلط، لكن مش حماية حقيقية لو حد تاني فتح نفس الجهاز. أي حد عنده الجهاز يقدر يبدّل المستخدم.</div>';

    html += '<div class="seg" style="margin-top:12px">' +
      '<button class="' + (tab === 'users' ? 'active' : '') + '" data-tab="users">المستخدمون</button>' +
      '<button class="' + (tab === 'audit' ? 'active' : '') + '" data-tab="audit">سجل الحركة</button>' +
    '</div>';

    if (tab === 'users') {
      html += '<div class="card"><div class="section-head" style="margin-bottom:8px"><h2>المستخدم الحالي</h2></div>' +
        UI.field({ label: 'بتستخدم التطبيق باسم', name: 'current', options: users.map(function (u) {
          return { value: u.id, label: u.name + ' — ' + (ROLE_LABEL[u.role] || u.role) };
        }), value: me ? me.id : '' }) +
        '<div class="tiny muted">تبديل المستخدم بيتسجل في سجل الحركة.</div>' +
      '</div>';

      html += '<div class="section"><div class="section-head"><h2>المستخدمون</h2>' +
        '<button class="link" id="addU">+ إضافة</button></div><div class="list">' +
        users.map(function (u) {
          return '<button class="list-item" data-edit-user="' + u.id + '">' +
            '<div class="avatar">' + U.esc(U.initials(u.name)) + '</div>' +
            '<div class="main"><div class="title">' + U.esc(u.name) + (me && me.id === u.id ? ' · أنت' : '') + '</div>' +
            '<div class="meta">' + U.esc(ROLE_LABEL[u.role] || u.role) + '</div></div>' +
            '<div class="end">' + UI.badge(ROLE_LABEL[u.role] || u.role, u.role === 'owner' ? 'blue' : 'gray') + '</div></button>';
        }).join('') + '</div></div>';

      html += '<div class="section"><div class="section-head"><h2>الصلاحيات لكل دور</h2></div>' +
        '<div class="table-card"><div class="table-wrap"><table class="table">' +
        '<thead><tr><th>الصلاحية</th>' + Object.keys(ROLE_LABEL).map(function (r) {
          return '<th class="num">' + ROLE_LABEL[r] + '</th>';
        }).join('') + '</tr></thead><tbody>' +
        Object.keys(PERM_LABEL).map(function (p) {
          return '<tr><td>' + U.esc(PERM_LABEL[p]) + '</td>' + Object.keys(ROLE_LABEL).map(function (r) {
            const list = ROLE_PERMS[r] || [];
            const ok = list.indexOf('*') >= 0 || list.indexOf(p) >= 0;
            return '<td class="num">' + (ok ? '<span style="color:#1B7F4D">✓</span>' : '<span class="muted">—</span>') + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div></div></div>';
    }

    if (tab === 'audit') {
      const all = await Audit.list();
      const rows = all.slice(0, 150);
      html += '<div class="section"><div class="section-head"><h2>سجل الحركة</h2>' +
        '<button class="link" id="csvAudit">CSV</button></div>';
      if (!rows.length) {
        html += '<div class="card tight small muted center">السجل فاضي.</div>';
      } else {
        html += '<div class="list">' + rows.map(function (r) {
          const t = new Date(r.ts);
          const hh = U.pad(t.getHours()) + ':' + U.pad(t.getMinutes());
          return '<div class="list-item" style="cursor:default">' +
            '<div class="avatar" style="font-size:10px">' + U.esc((ROLE_LABEL[r.role] || '؟').slice(0, 3)) + '</div>' +
            '<div class="main"><div class="title">' + U.esc(r.action) + '</div>' +
            '<div class="meta">' + U.esc(r.userName || '—') + ' · ' + U.fmtDate(r.ts.slice(0, 10)) + ' ' + hh +
            (r.details ? ' · ' + U.esc(r.details) : '') + '</div></div></div>';
        }).join('') + '</div>';
        html += '<div class="tiny muted center" style="margin-top:8px">آخر ' + rows.length + ' من ' + all.length + ' حركة</div>';
      }
      html += '</div>';
    }

    el.innerHTML = html;
    bindGo(el);

    el.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('/admin?tab=' + b.getAttribute('data-tab')); });
    });

    const cur = el.querySelector('[name=current]');
    if (cur) cur.addEventListener('change', async function () {
      try {
        await Perm.switchTo(cur.value);
        UI.toast('اتغيّر المستخدم', 'ok');
        App.go('/');
      } catch (e) { UI.toast(e.message, 'bad'); }
    });

    function userForm(u) {
      UI.formModal({
        title: u ? 'تعديل مستخدم' : 'مستخدم جديد', submit: 'حفظ',
        body: UI.field({ label: 'الاسم', name: 'name', required: true, value: u ? u.name : '' }) +
          UI.field({ label: 'الدور', name: 'role', options: Object.keys(ROLE_LABEL).map(function (r) {
            return { value: r, label: ROLE_LABEL[r] };
          }), value: u ? u.role : 'supervisor' }),
        async onSubmit(data) {
          await Perm.saveUser(data, u ? u.id : null);
          UI.toast('تم الحفظ', 'ok');
          App.refresh();
        }
      });
    }

    const add = el.querySelector('#addU');
    if (add) add.addEventListener('click', function () { userForm(null); });
    el.querySelectorAll('[data-edit-user]').forEach(function (b) {
      b.addEventListener('click', function () {
        const u = users.find(function (x) { return x.id === b.getAttribute('data-edit-user'); });
        if (u) userForm(u);
      });
    });

    const csv = el.querySelector('#csvAudit');
    if (csv) csv.addEventListener('click', async function () {
      const all = await Audit.list();
      U.downloadCsv('audit-log.csv', [['التاريخ', 'المستخدم', 'الدور', 'العملية', 'النوع', 'التفاصيل']]
        .concat(all.map(function (r) {
          return [r.ts, r.userName, ROLE_LABEL[r.role] || r.role, r.action, r.entity, r.details];
        })));
      UI.toast('تم التصدير', 'ok');
    });
  }
};
