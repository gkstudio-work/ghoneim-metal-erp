'use strict';

/* =========================================================
   Views — الموردين / المشتريات
   ========================================================= */

/* ------------------------------ الموردين ------------------------------ */
Views.suppliers = {
  title: 'الموردين',
  async render(el) {
    const D = await Model.load(true);
    let html = UI.pageHeader('الموردين', U.count(D.suppliers.length, 'مورد', 'موردين'),
      '<button class="btn primary sm" data-go="/suppliers/new">' + I.icon('plus') + ' جديد</button>');
    if (!D.suppliers.length) {
      html += '<div class="card">' + UI.empty('truck', 'مفيش موردين. أضف المورد الأول عشان تسجل فواتير الشراء.',
        '<button class="btn primary sm" data-go="/suppliers/new">إضافة مورد</button>') + '</div>';
    } else {
      html += '<div class="list">' + D.suppliers.map(function (s) {
        const bal = Model.supplierBalance(D, s.id);
        return '<button class="list-item" data-go="/suppliers/' + s.id + '">' +
          '<div class="avatar">' + U.esc(U.initials(s.name)) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(s.name) + '</div>' +
          '<div class="meta">' + U.esc(s.phone || 'بدون رقم') + '</div></div>' +
          '<div class="end"><div class="amt ' + (bal > 0 ? 'neg' : '') + '">' + U.money(bal) + '</div>' +
          '<div class="tiny muted">مستحق</div></div></button>';
      }).join('') + '</div>';
    }
    el.innerHTML = html;
    bindGo(el);
  }
};

Views.supplierNew = {
  title: 'مورد جديد',
  async render(el) {
    el.innerHTML = partyFormHtml('supplier', null);
    bindPartyForm(el, 'supplier', null);
  }
};

Views.supplierEdit = {
  title: 'تعديل مورد',
  async render(el, params) {
    const D = await Model.load(true);
    const s = D.maps.supplier.get(params.id);
    if (!s) { el.innerHTML = UI.empty('truck', 'المورد غير موجود'); return; }
    el.innerHTML = partyFormHtml('supplier', s);
    bindPartyForm(el, 'supplier', s);
  }
};

Views.supplierDetail = {
  title: 'مورد',
  async render(el, params) {
    const D = await Model.load(true);
    const s = D.maps.supplier.get(params.id);
    if (!s) { el.innerHTML = UI.empty('truck', 'المورد غير موجود'); return; }

    const bal = Model.supplierBalance(D, s.id);
    const total = Model.supplierPurchases(D, s.id);
    const paid = Model.supplierPaid(D, s.id);
    const ledger = Model.supplierLedger(D, s.id).slice().reverse();

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(s.name) + '</h2>' +
      '<div class="small muted">' + U.esc(s.phone || 'بدون رقم') + (s.address ? ' · ' + U.esc(s.address) : '') + '</div></div>' +
      '<button class="icon-btn dark" data-go="/suppliers/' + s.id + '/edit">' + I.icon('edit') + '</button></div>' +
      '<div class="divider"></div>' +
      '<div class="kv"><span class="k">إجمالي المشتريات</span><span class="v">' + U.money(total) + '</span></div>' +
      '<div class="kv"><span class="k">إجمالي المدفوع</span><span class="v">' + U.money(paid) + '</span></div>' +
      '<div class="kv"><span class="k">المستحق للمورد</span><span class="v" style="color:' + (bal > 0 ? '#B3261E' : '#1B7F4D') + '">' + U.money(bal) + '</span></div>' +
      (s.notes ? '<div class="divider"></div><div class="small muted">' + U.esc(s.notes) + '</div>' : '') +
    '</div>';

    html += '<div class="section" style="margin-top:12px"><div class="btn-row">' +
      '<button class="btn primary sm" data-new-purchase>فاتورة شراء</button>' +
      '<button class="btn ghost sm" data-new-payment>دفعة</button>' +
    '</div></div>';

    html += '<div class="section"><div class="section-head"><h2>كشف الحساب</h2></div>';
    if (!ledger.length) {
      html += '<div class="card tight small muted">مفيش حركات على المورد.</div>';
    } else {
      html += '<div class="list">' + ledger.map(function (r) {
        return '<div class="list-item" style="cursor:default"><div class="main">' +
          '<div class="title">' + U.esc(r.kind) + ' ' + U.esc(r.ref) + '</div>' +
          '<div class="meta">' + U.fmtDate(r.date) + ' · ' + U.esc(r.desc) + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(r.credit > 0 ? r.credit : r.debit) + '</div>' +
          '<div class="tiny muted">الرصيد ' + U.fmt(r.balance) + '</div></div></div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    el.innerHTML = html;
    bindGo(el);
    el.querySelector('[data-new-purchase]').addEventListener('click', function () {
      App.go('/purchases/new?supplier=' + s.id);
    });
    el.querySelector('[data-new-payment]').addEventListener('click', function () {
      App.go('/payments/new?type=payment&party=supplier&partyId=' + s.id);
    });
  }
};

function partyFormHtml(kind, p) {
  const v = p || {};
  const isCust = kind === 'customer';
  let html = '<div class="card">';
  html += UI.field({ label: isCust ? 'اسم العميل' : 'اسم المورد', name: 'name', value: v.name, required: true });
  html += UI.fieldRow(
    { label: 'رقم التليفون', name: 'phone', value: v.phone, type: 'tel', inputmode: 'tel' },
    { label: 'العنوان', name: 'address', value: v.address }
  );
  if (isCust) {
    html += UI.field({ label: 'الشركة / الجهة', name: 'company', value: v.company, placeholder: 'اختياري' });
  }
  html += UI.field({ label: 'ملاحظات', name: 'notes', value: v.notes, type: 'textarea' });
  html += '</div>';
  html += '<div class="sticky-save"><button class="btn primary block" id="saveParty">' +
    (p ? 'حفظ التعديلات' : (isCust ? 'إضافة العميل' : 'إضافة المورد')) + '</button></div>';
  return html;
}

function bindPartyForm(el, kind, p) {
  el.querySelector('#saveParty').addEventListener('click', async function () {
    const data = {};
    el.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
    try {
      const rec = await Store.saveParty(kind, {
        name: data.name, phone: data.phone, address: data.address,
        company: data.company || '', notes: data.notes
      }, p ? p.id : null);
      UI.toast('تم الحفظ', 'ok');
      App.go((kind === 'customer' ? '/customers/' : '/suppliers/') + rec.id);
    } catch (e) {
      UI.toast(e.message || 'حصل خطأ', 'bad');
    }
  });
}

/* ------------------------------ المشتريات ------------------------------ */
Views.purchases = {
  title: 'المشتريات',
  async render(el) {
    const D = await Model.load(true);
    window.__products = D.products;
    let html = UI.pageHeader('المشتريات', 'فواتير الشراء والاستلام',
      '<button class="btn primary sm" data-go="/purchases/new">' + I.icon('plus') + ' جديدة</button>');
    if (!D.purchases.length) {
      html += '<div class="card">' + UI.empty('cart', 'مفيش فواتير شراء. سجّل فاتورة من المورد واستلمها عشان المخزون يزيد.',
        '<button class="btn primary sm" data-go="/purchases/new">فاتورة شراء</button>') + '</div>';
    } else {
      const rows = D.purchases.slice().sort(function (a, b) {
        return (a.date + a.number) < (b.date + b.number) ? 1 : -1;
      });
      html += '<div class="list">' + rows.map(function (p) {
        const s = D.maps.supplier.get(p.supplierId);
        const total = Model.purchaseTotal(p);
        return '<button class="list-item" data-go="/purchases/' + p.id + '">' +
          '<div class="avatar">' + U.esc(U.initials(s ? s.name : '؟')) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(s ? s.name : 'مورد') + '</div>' +
          '<div class="meta">' + U.esc(p.number) + ' · ' + U.fmtDate(p.date) + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(total) + '</div>' +
          '<div class="tiny" style="margin-top:3px">' +
            (p.status === 'received' ? UI.badge('مستلمة', 'ok') : UI.badge('مسودة', 'warn')) + '</div></div></button>';
      }).join('') + '</div>';
    }
    el.innerHTML = html;
    bindGo(el);
  }
};

Views.purchaseNew = {
  title: 'فاتورة شراء',
  async render(el, params) {
    const D = await Model.load(true);
    window.__products = D.products;
    const editId = params.params ? params.params.id : null;
    const editing = editId ? D.purchases.find(function (x) { return x.id === editId; }) : null;
    if (editing && editing.status === 'received') {
      el.innerHTML = '<div class="card">' + UI.empty('alert', 'الفاتورة مستلمة — مينفعش تتعدل.') + '</div>';
      bindGo(el);
      return;
    }
    if (!D.suppliers.length) {
      el.innerHTML = '<div class="card">' + UI.empty('truck', 'محتاج تضيف مورد الأول.',
        '<button class="btn primary sm" data-go="/suppliers/new">إضافة مورد</button>') + '</div>';
      bindGo(el);
      return;
    }
    if (!D.products.length) {
      el.innerHTML = '<div class="card">' + UI.empty('box', 'محتاج تضيف منتجات الأول.',
        '<button class="btn primary sm" data-go="/products/new">إضافة منتج</button>') + '</div>';
      bindGo(el);
      return;
    }

    const preselect = editing ? editing.supplierId : (params.query.supplier || '');
    const supplierOpts = [{ value: '', label: 'اختر المورد' }].concat(D.suppliers.map(function (s) {
      return { value: s.id, label: s.name };
    }));

    let html = '<div class="card">';
    html += UI.field({ label: 'المورد', name: 'supplierId', required: true, options: supplierOpts, value: preselect });
    html += UI.field({ label: 'تاريخ الفاتورة', name: 'date', type: 'date', value: editing ? editing.date : U.today(), required: true });
    html += '</div>';

    html += '<div class="card" style="margin-top:10px">' + UI.linesEditor({
      products: D.products,
      priceMap: buildPriceMap(D, 'supplier', preselect),
      lines: editing ? editing.lines : null,
      title: 'أصناف الفاتورة',
      priceHint: 'سعر الشراء'
    }) + '</div>';

    html += '<div class="card" style="margin-top:10px">' +
      UI.field({ label: 'خصم على الفاتورة', name: 'discount', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: editing ? editing.discount : 0 }) +
      UI.field({ label: 'ملاحظات', name: 'notes', type: 'textarea', value: editing ? editing.notes : '' }) +
      '</div>';

    html += '<div class="sticky-save"><button class="btn primary block" id="savePurchase">' +
      (editing ? 'حفظ التعديلات' : 'حفظ الفاتورة كمسودة') + '</button>' +
      '<div class="tiny muted center" style="margin-top:6px">المخزون مش هيزيد غير لما تعمل استلام</div></div>';

    el.innerHTML = html;
    bindGo(el);

    const supSelect = el.querySelector('[name=supplierId]');
    supSelect.addEventListener('change', function () {
      const container = el.querySelector('[data-lines]');
      const map = buildPriceMap(D, 'supplier', supSelect.value);
      container.setAttribute('data-price-map', JSON.stringify(map));
      container.querySelectorAll('[data-line]').forEach(function (row) {
        const pid = row.querySelector('[data-f=productId]').value;
        if (pid && map[pid] != null) row.querySelector('[data-f=price]').value = map[pid];
      });
      UI.recalc(container);
    });

    el.querySelector('#savePurchase').addEventListener('click', async function () {
      const data = {};
      el.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      const lines = UI.readLines(el.querySelector('[data-lines]'));
      try {
        const rec = await Store.savePurchase({
          supplierId: data.supplierId, date: data.date, lines: lines,
          discount: data.discount, notes: data.notes
        }, editing ? editing.id : null);
        UI.toast(editing ? 'تم حفظ التعديلات' : 'تم حفظ الفاتورة', 'ok');
        App.go('/purchases/' + rec.id);
      } catch (e) {
        UI.toast(e.message || 'حصل خطأ', 'bad');
      }
    });
  }
};

function buildPriceMap(D, kind, partyId) {
  const map = {};
  D.products.forEach(function (p) {
    const special = partyId ? Store.priceFor(D, kind, p.id, partyId) : null;
    map[p.id] = special != null ? special : U.num(kind === 'supplier' ? p.purchasePrice : p.salePrice);
  });
  return map;
}

Views.purchaseDetail = {
  title: 'فاتورة شراء',
  async render(el, params) {
    const D = await Model.load(true);
    const p = D.purchases.find(function (x) { return x.id === params.id; });
    if (!p) { el.innerHTML = UI.empty('cart', 'الفاتورة غير موجودة'); return; }
    const s = D.maps.supplier.get(p.supplierId);
    const total = Model.purchaseTotal(p);

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(p.number) + '</h2>' +
      '<div class="small muted">' + U.esc(s ? s.name : 'مورد') + ' · ' + U.fmtDate(p.date) + '</div></div>' +
      (p.status === 'received' ? UI.badge('مستلمة', 'ok') : UI.badge('مسودة', 'warn')) + '</div>' +
    '</div>';

    html += '<div class="card" style="margin-top:10px"><div class="table-wrap"><table class="table">' +
      '<thead><tr><th>الصنف</th><th class="num">كمية</th><th class="num">سعر</th><th class="num">إجمالي</th></tr></thead><tbody>' +
      (p.lines || []).map(function (l) {
        const pr = D.maps.product.get(l.productId);
        return '<tr><td>' + U.esc(pr ? pr.name : 'منتج') + '</td>' +
          '<td class="num">' + U.fmt(l.qty) + '</td>' +
          '<td class="num">' + U.fmt(l.price) + '</td>' +
          '<td class="num">' + U.fmt(U.num(l.qty) * U.num(l.price)) + '</td></tr>';
      }).join('') +
      '</tbody><tfoot>' +
      (U.num(p.discount) ? '<tr><td colspan="3">خصم</td><td class="num">-' + U.fmt(p.discount) + '</td></tr>' : '') +
      '<tr><td colspan="3">الإجمالي</td><td class="num">' + U.money(total) + '</td></tr>' +
      '</tfoot></table></div></div>';

    if (p.notes) html += '<div class="card note" style="margin-top:10px">' + U.esc(p.notes) + '</div>';

    html += '<div class="section" style="margin-top:12px"><div class="btn-row">';
    if (p.status !== 'received') {
      html += '<button class="btn primary" id="receiveBtn">' + I.icon('check') + ' استلام للمخزن</button>';
      html += '<button class="btn ghost" data-go="/purchases/' + p.id + '/edit">تعديل</button>';
      html += '<button class="btn danger" id="deleteBtn">حذف</button>';
    } else {
      html += '<button class="btn ghost" id="payBtn">دفعة للمورد</button>';
      html += '<button class="btn ghost" data-go="/suppliers/' + p.supplierId + '">المورد</button>';
    }
    html += '</div></div>';

    el.innerHTML = html;
    bindGo(el);

    const rec = el.querySelector('#receiveBtn');
    if (rec) {
      rec.addEventListener('click', function () {
        UI.confirm({
          title: 'استلام الفاتورة',
          message: 'هتتسجل حركة استلام لكل صنف في المخزن الرئيسي، والفاتورة مش هتتعدل بعد كده.',
          ok: 'استلام'
        }).then(async function (ok) {
          if (!ok) return;
          try {
            await Store.receivePurchase(p.id, U.today());
            UI.toast('تم الاستلام وتحديث المخزون', 'ok');
            App.refresh();
          } catch (e) { UI.toast(e.message || 'حصل خطأ', 'bad'); }
        });
      });
    }
    const del = el.querySelector('#deleteBtn');
    if (del) {
      del.addEventListener('click', function () {
        UI.confirm({ title: 'حذف الفاتورة', message: 'مسودة الفاتورة هتتحذف نهائيًا.', ok: 'حذف', danger: true })
          .then(async function (ok) {
            if (!ok) return;
            await DB.del('purchases', p.id);
            Model.invalidate();
            UI.toast('تم الحذف', 'ok');
            App.go('/purchases');
          });
      });
    }
    const pay = el.querySelector('#payBtn');
    if (pay) {
      pay.addEventListener('click', function () {
        App.go('/payments/new?type=payment&party=supplier&partyId=' + p.supplierId);
      });
    }
  }
};
