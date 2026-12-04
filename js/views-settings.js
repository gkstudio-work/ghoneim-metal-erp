'use strict';

/* =========================================================
   Views — الإعدادات والنسخ الاحتياطي
   ========================================================= */
Views.settings = {
  title: 'الإعدادات',
  async render(el) {
    const D = await Model.load(true);
    const company = (await DB.getMeta('company', null)) || { name: 'GHONEIM METAL', phone: '', address: '', notes: '' };

    let html = UI.pageHeader('الإعدادات', 'بيانات الشركة والنسخ الاحتياطي', '');

    html += '<div class="card"><div class="section-head" style="margin-bottom:8px"><h2>بيانات الشركة</h2></div>' +
      UI.field({ label: 'اسم الشركة', name: 'name', value: company.name }) +
      UI.fieldRow(
        { label: 'التليفون', name: 'phone', value: company.phone, type: 'tel' },
        { label: 'العنوان', name: 'address', value: company.address }
      ) +
      UI.field({ label: 'ملاحظات', name: 'notes', value: company.notes, type: 'textarea' }) +
      '<button class="btn primary sm block" id="saveCompany">حفظ بيانات الشركة</button>' +
    '</div>';

    html += '<div class="section"><div class="section-head"><h2>المخازن</h2>' +
      '<button class="link" id="addWh">+ إضافة</button></div><div class="list">' +
      D.warehouses.map(function (w) {
        return '<div class="list-item" style="cursor:default"><div class="avatar">' + I.icon('layers') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(w.name) + '</div>' +
          '<div class="meta">' + (w.isDefault ? 'المخزن الافتراضي' : 'مخزن') + '</div></div></div>';
      }).join('') + '</div></div>';

    html += '<div class="section"><div class="section-head"><h2>الخزائن والبنوك</h2>' +
      '<button class="link" data-go="/payments?tab=accounts">إدارة</button></div><div class="list">' +
      D.accounts.map(function (a) {
        return '<button class="list-item" data-go="/accounts/' + a.id + '"><div class="avatar">' + I.icon(a.type === 'bank' ? 'bank' : 'wallet') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(a.name) + '</div>' +
          '<div class="meta">' + (a.type === 'bank' ? 'بنك' : 'خزنة') + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(Model.accountBalance(D, a.id)) + '</div></div></button>';
      }).join('') + '</div></div>';

    html += '<div class="section"><div class="section-head"><h2>النسخ الاحتياطي</h2></div>' +
      '<div class="card">' +
        '<p class="small muted" style="margin-bottom:10px">البيانات محفوظة على الجهاز ده بس. اعمل نسخة احتياطية كل فترة، وأي نسخة تفتحها على جهاز تاني هتلاقي كل حاجة زي ما هي.</p>' +
        '<button class="btn primary block" id="exportBtn">' + I.icon('download') + ' تصدير نسخة احتياطية (JSON)</button>' +
        '<div style="height:8px"></div>' +
        '<button class="btn ghost block" id="importBtn">' + I.icon('upload') + ' استيراد نسخة احتياطية</button>' +
        '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
      '</div></div>';

    html += '<div class="section"><div class="section-head"><h2>عن التطبيق</h2></div>' +
      '<div class="card"><div class="kv"><span class="k">الإصدار</span><span class="v">1.0 — المرحلة الأولى</span></div>' +
      '<div class="kv"><span class="k">الوحدات</span><span class="v">منتجات · مخزن · مشتريات · عملاء · أوامر · خزنة · تقارير</span></div>' +
      '<div class="kv"><span class="k">التخزين</span><span class="v">IndexedDB على الجهاز</span></div>' +
      '<div class="kv"><span class="k">يعمل أوفلاين</span><span class="v">نعم</span></div></div></div>';

    html += '<div class="section"><button class="btn danger block" id="resetBtn">مسح كل البيانات</button></div>';

    el.innerHTML = html;
    bindGo(el);

    el.querySelector('#saveCompany').addEventListener('click', async function () {
      const data = {};
      el.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      await DB.setMeta('company', {
        name: data.name || 'GHONEIM METAL', phone: data.phone || '',
        address: data.address || '', notes: data.notes || ''
      });
      UI.toast('تم حفظ بيانات الشركة', 'ok');
    });

    el.querySelector('#addWh').addEventListener('click', function () {
      UI.formModal({
        title: 'مخزن جديد', submit: 'إضافة',
        body: UI.field({ label: 'اسم المخزن', name: 'name', required: true, placeholder: 'مثال: مخزن الفرع' }),
        async onSubmit(data) {
          if (!String(data.name || '').trim()) return 'اكتب اسم المخزن';
          await DB.put('warehouses', { id: DB.uid(), name: data.name, isDefault: false, createdAt: new Date().toISOString() });
          Model.invalidate();
          UI.toast('تمت إضافة المخزن', 'ok');
          App.refresh();
        }
      });
    });

    el.querySelector('#exportBtn').addEventListener('click', async function () {
      const data = await Store.exportAll();
      const stamp = U.today();
      U.download('ghoneim-metal-backup-' + stamp + '.json', JSON.stringify(data, null, 2), 'application/json');
      UI.toast('تم تصدير النسخة الاحتياطية', 'ok');
    });

    const fileInput = el.querySelector('#importFile');
    el.querySelector('#importBtn').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        let payload;
        try { payload = JSON.parse(reader.result); } catch (e) { UI.toast('الملف مش JSON صالح', 'bad'); return; }
        UI.confirm({
          title: 'استيراد نسخة احتياطية',
          message: 'كل البيانات الحالية هتتستبدل ببيانات الملف. متأكد؟',
          ok: 'استيراد', danger: true
        }).then(async function (ok) {
          if (!ok) return;
          try {
            await Store.importAll(payload);
            await Store.ensureBasics();
            UI.toast('تم استيراد البيانات', 'ok');
            App.refresh();
          } catch (e) { UI.toast(e.message || 'فشل الاستيراد', 'bad'); }
        });
      };
      reader.readAsText(file);
    });

    el.querySelector('#resetBtn').addEventListener('click', function () {
      UI.confirm({
        title: 'مسح كل البيانات',
        message: 'كل المنتجات والعملاء والموردين والحركات هتتحذف نهائيًا. اعمل نسخة احتياطية الأول.',
        ok: 'مسح الكل', danger: true
      }).then(async function (ok) {
        if (!ok) return;
        await Store.resetAll();
        UI.toast('تم مسح البيانات', 'ok');
        App.go('/');
      });
    });
  }
};
