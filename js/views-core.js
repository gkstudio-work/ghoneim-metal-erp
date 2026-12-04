'use strict';

/* =========================================================
   Views — الرئيسية / المنتجات / المخزن
   ========================================================= */
const Views = {};

/* ------------------------------ الرئيسية ------------------------------ */
Views.home = {
  title: 'الرئيسية',
  async render(el) {
    const D = await Model.load(true);
    const ym = U.today().slice(0, 7);
    const monthInvoices = D.invoices.filter(function (i) { return i.date.startsWith(ym); });
    const monthSales = monthInvoices.reduce(function (s, i) { return s + Model.invoiceTotal(i); }, 0);
    const custBal = D.customers.reduce(function (s, c) { return s + Model.customerBalance(D, c.id); }, 0);
    const supBal = D.suppliers.reduce(function (s, x) { return s + Model.supplierBalance(D, x.id); }, 0);
    const cash = Model.cashTotal(D);
    const low = Model.lowStock(D);
    const openOrders = D.orders.filter(function (o) { return Model.orderStatus(D, o) !== 'done'; });
    const recent = D.invoices.slice().sort(function (a, b) {
      return a.date === b.date ? 0 : (a.date < b.date ? 1 : -1);
    }).slice(0, 4);

    let html = '';
    html += '<div class="card hero">' +
      '<div class="kicker">مبيعات ' + U.esc(U.monthLabel(ym)) + '</div>' +
      '<div class="amount">' + U.money(monthSales) + '</div>' +
      '<div class="sub">' + U.count(monthInvoices.length, 'فاتورة', 'فواتير') + ' — ' + U.count(D.products.length, 'منتج', 'منتجات') + ' في الكتالوج</div>' +
      '<div class="hero-actions">' +
        '<button data-go="/orders/new">' + I.icon('file') + '<span>أمر بيع</span></button>' +
        '<button data-go="/purchases/new">' + I.icon('cart') + '<span>فاتورة شراء</span></button>' +
        '<button data-go="/payments/new?type=receipt">' + I.icon('arrowIn') + '<span>قبض</span></button>' +
        '<button data-go="/payments/new?type=payment">' + I.icon('arrowOut') + '<span>صرف</span></button>' +
      '</div>' +
    '</div>';

    html += '<div class="section" style="margin-top:12px"><div class="grid2">' +
      statCard('مستحقات العملاء', U.money(custBal), 'إجمالي اللي ليك', custBal < 0 ? 'neg' : '') +
      statCard('مستحق للموردين', U.money(supBal), 'إجمالي اللي عليك', '') +
      statCard('الخزنة والبنك', U.money(cash), D.accounts.length + ' حساب', cash < 0 ? 'neg' : '') +
      statCard('قيمة المخزون', U.money(Model.stockValue(D)), 'بمتوسط التكلفة', '') +
    '</div></div>';

    if (low.length) {
      html += '<div class="section"><div class="section-head"><h2>تنبيهات المخزن</h2>' +
        '<button class="link" data-go="/stock">الكل</button></div>';
      low.slice(0, 3).forEach(function (p) {
        html += '<div class="alert-item">' + I.icon('alert') + '<span class="grow">' + U.esc(p.name) +
          ' — المتاح ' + U.fmt(Model.stockOf(D, p.id)) + ' (الحد ' + U.fmt(p.minStock) + ')</span></div>';
      });
      html += '</div>';
    }

    if (openOrders.length) {
      html += '<div class="section"><div class="section-head"><h2>أوامر بيع مفتوحة</h2>' +
        '<button class="link" data-go="/orders">الكل</button></div><div class="list">';
      openOrders.slice(0, 3).forEach(function (o) {
        const c = D.maps.customer.get(o.customerId);
        const st = Model.orderStatus(D, o);
        html += '<button class="list-item" data-go="/orders/' + o.id + '">' +
          '<div class="avatar">' + U.esc(U.initials(c ? c.name : '؟')) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(o.number) + ' — ' + U.esc(c ? c.name : 'عميل') + '</div>' +
          '<div class="meta">' + U.fmtDate(o.date) + ' · ' + U.money(Model.linesTotal(o.lines, o.discount)) + '</div></div>' +
          '<div class="end">' + UI.statusBadge(st) + '</div></button>';
      });
      html += '</div></div>';
    }

    html += '<div class="section"><div class="section-head"><h2>آخر الفواتير</h2>' +
      '<button class="link" data-go="/orders">الأوامر</button></div>';
    if (!recent.length) {
      html += '<div class="card">' + UI.empty('box', 'مفيش بيانات لسه. ابدأ بإضافة منتجاتك، وبعدها الموردين والعملاء، وأول أمر بيع هيتحول لفاتورة عند التسليم.',
        '<button class="btn primary sm" data-go="/products/new">إضافة أول منتج</button>') + '</div>';
    } else {
      html += '<div class="list">';
      recent.forEach(function (inv) {
        const c = D.maps.customer.get(inv.customerId);
        html += '<button class="list-item" data-go="/orders/' + (inv.orderId || '') + '">' +
          '<div class="avatar">' + U.esc(U.initials(c ? c.name : '؟')) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(inv.number) + '</div>' +
          '<div class="meta">' + U.esc(c ? c.name : 'عميل') + ' · ' + U.fmtDate(inv.date) + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(Model.invoiceTotal(inv)) + '</div></div></button>';
      });
      html += '</div>';
    }
    html += '</div>';

    el.innerHTML = html;
    el.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { App.go(b.getAttribute('data-go')); });
    });
  }
};

function statCard(label, value, note, cls) {
  return '<div class="stat"><div class="label">' + U.esc(label) + '</div>' +
    '<div class="value ' + (cls || '') + '">' + U.esc(value) + '</div>' +
    (note ? '<div class="note">' + U.esc(note) + '</div>' : '') + '</div>';
}

/* ------------------------------ المنتجات ------------------------------ */
Views.products = {
  title: 'المنتجات',
  async render(el) {
    const D = await Model.load(true);
    window.__products = D.products;

    let html = UI.pageHeader('المنتجات', U.count(D.products.length, 'منتج', 'منتجات'),
      '<button class="btn primary sm" data-go="/products/new">' + I.icon('plus') + ' جديد</button>');

    if (!D.products.length) {
      html += '<div class="card">' + UI.empty('box', 'مفيش منتجات بعد. أضف أول منتج بأسمائه وأسعاره.',
        '<button class="btn primary sm" data-go="/products/new">إضافة منتج</button>') + '</div>';
      el.innerHTML = html;
      bindGo(el);
      return;
    }

    html += '<div class="search">' + I.icon('search') +
      '<input id="prodSearch" placeholder="ابحث بالاسم أو الكود أو الشركة" autocomplete="off"></div>';
    html += '<div class="list" id="prodList"></div>';
    el.innerHTML = html;

    function paint(q) {
      const term = (q || '').trim().toLowerCase();
      const rows = D.products.filter(function (p) {
        if (!term) return true;
        return [p.name, p.code, p.targetCompany, p.desc].join(' ').toLowerCase().indexOf(term) !== -1;
      }).sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); });

      const box = el.querySelector('#prodList');
      if (!rows.length) {
        box.innerHTML = '<div class="empty" style="padding:24px">لا نتائج للبحث</div>';
        return;
      }
      box.innerHTML = rows.map(function (p) {
        const qty = Model.stockOf(D, p.id);
        const min = U.num(p.minStock);
        const cls = min > 0 && qty <= min ? 'bad' : (qty > 0 ? 'ok' : 'gray');
        return '<button class="list-item" data-go="/products/' + p.id + '">' +
          '<div class="avatar">' + U.esc(U.initials(p.name)) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(p.name) + '</div>' +
          '<div class="meta">' + (p.code ? U.esc(p.code) + ' · ' : '') +
            (p.targetCompany ? U.esc(p.targetCompany) : 'بدون شركة مستهدفة') + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(p.salePrice) + '</div>' +
          '<div class="tiny" style="margin-top:3px">' + UI.badge(U.fmt(qty) + ' ' + (p.unit || 'قطعة'), cls) + '</div></div>' +
        '</button>';
      }).join('');
      bindGo(box);
    }

    paint('');
    el.querySelector('#prodSearch').addEventListener('input', U.debounce(function (e) {
      paint(e.target.value);
    }, 150));
    bindGo(el);
  }
};

Views.productNew = {
  title: 'منتج جديد',
  async render(el) {
    const D = await Model.load(true);
    el.innerHTML = productFormHtml(null);
    bindProductForm(el, D, null);
  }
};

Views.productEdit = {
  title: 'تعديل منتج',
  async render(el, params) {
    const D = await Model.load(true);
    const p = D.maps.product.get(params.id);
    if (!p) { el.innerHTML = UI.empty('box', 'المنتج غير موجود'); return; }
    el.innerHTML = productFormHtml(p);
    bindProductForm(el, D, p);
  }
};

function productFormHtml(p) {
  const v = p || {};
  let html = '<div class="card">';
  html += UI.field({ label: 'اسم المنتج', name: 'name', value: v.name, required: true, placeholder: 'مثال: قطاع ألومنيوم ٣ متر' });
  html += UI.fieldRow(
    { label: 'الكود', name: 'code', value: v.code, placeholder: 'اختياري' },
    { label: 'الوحدة', name: 'unit', value: v.unit || 'قطعة', placeholder: 'قطعة / متر / كجم' }
  );
  html += UI.field({ label: 'الشركة المستهدفة', name: 'targetCompany', value: v.targetCompany, placeholder: 'مثال: شركات الألومنيوم' });
  html += UI.field({ label: 'الوصف', name: 'description', value: v.description, type: 'textarea', placeholder: 'تفاصيل المقاس أو التشطيب' });
  html += UI.fieldRow(
    { label: 'سعر الشراء الافتراضي', name: 'purchasePrice', value: v.purchasePrice, type: 'number', inputmode: 'decimal', step: 'any', min: 0 },
    { label: 'سعر البيع الافتراضي', name: 'salePrice', value: v.salePrice, type: 'number', inputmode: 'decimal', step: 'any', min: 0 }
  );
  html += UI.field({ label: 'حد التنبيه في المخزن', name: 'minStock', value: v.minStock, type: 'number', inputmode: 'decimal', step: 'any', min: 0, hint: 'لما الرصيد يوصل للرقم ده أو أقل، هيظهر تنبيه' });
  html += '</div>';
  html += '<div class="sticky-save"><button class="btn primary block" id="saveProduct">' +
    (p ? 'حفظ التعديلات' : 'إضافة المنتج') + '</button></div>';
  return html;
}

function bindProductForm(el, D, p) {
  el.querySelector('#saveProduct').addEventListener('click', async function () {
    const form = el.querySelector('.card');
    const data = {};
    form.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
    try {
      const rec = await Store.saveProduct({
        name: data.name, code: data.code, unit: data.unit || 'قطعة',
        targetCompany: data.targetCompany, description: data.description,
        purchasePrice: U.num(data.purchasePrice), salePrice: U.num(data.salePrice),
        minStock: U.num(data.minStock)
      }, p ? p.id : null);
      UI.toast(p ? 'تم حفظ التعديلات' : 'تمت إضافة المنتج', 'ok');
      App.go('/products/' + rec.id);
    } catch (e) {
      UI.toast(e.message || 'حصل خطأ', 'bad');
    }
  });
}

Views.productDetail = {
  title: 'منتج',
  async render(el, params) {
    const D = await Model.load(true);
    window.__products = D.products;
    const p = D.maps.product.get(params.id);
    if (!p) { el.innerHTML = UI.empty('box', 'المنتج غير موجود'); return; }

    const qty = Model.stockOf(D, p.id);
    const cost = Model.costOf(D, p.id);
    const supPrices = D.supplierPrices.filter(function (x) { return x.productId === p.id; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    const custPrices = D.customerPrices.filter(function (x) { return x.productId === p.id; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    const moves = D.stockMoves.filter(function (m) { return m.productId === p.id; })
      .sort(function (a, b) { return (a.date + a.createdAt) < (b.date + b.createdAt) ? 1 : -1; }).slice(0, 12);

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(p.name) + '</h2>' +
      '<div class="small muted">' + (p.code ? U.esc(p.code) + ' · ' : '') + U.esc(p.targetCompany || 'بدون شركة مستهدفة') + '</div></div>' +
      '<button class="icon-btn dark" data-go="/products/' + p.id + '/edit">' + I.icon('edit') + '</button></div>' +
      (p.description ? '<div class="divider"></div><div class="small muted">' + U.esc(p.description) + '</div>' : '') +
      '</div>';

    html += '<div class="section" style="margin-top:10px"><div class="grid2">' +
      statCard('الرصيد الحالي', U.fmt(qty) + ' ' + (p.unit || 'قطعة'), 'حد التنبيه ' + U.fmt(p.minStock)) +
      statCard('سعر البيع', U.money(p.salePrice), 'افتراضي') +
      statCard('سعر الشراء', U.money(p.purchasePrice), 'افتراضي') +
      statCard('متوسط التكلفة', U.money(cost), 'من حركات الشراء') +
    '</div></div>';

    html += '<div class="section"><div class="section-head"><h2>أسعار الموردين</h2>' +
      '<button class="link" data-add-sup-price>+ إضافة</button></div>';
    if (!supPrices.length) {
      html += '<div class="card tight small muted">مفيش أسعار مسجلة. سجّل سعر كل مورد عشان يظهر تلقائي في فاتورة الشراء.</div>';
    } else {
      html += '<div class="list">' + supPrices.map(function (x) {
        const s = D.maps.supplier.get(x.partyId);
        return '<div class="list-item" style="cursor:default"><div class="main">' +
          '<div class="title">' + U.esc(s ? s.name : 'مورد') + '</div>' +
          '<div class="meta">' + U.fmtDate(x.date) + (x.note ? ' · ' + U.esc(x.note) : '') + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(x.price) + '</div></div></div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    html += '<div class="section"><div class="section-head"><h2>أسعار العملاء</h2>' +
      '<button class="link" data-add-cust-price>+ إضافة</button></div>';
    if (!custPrices.length) {
      html += '<div class="card tight small muted">مفيش أسعار خاصة. العميل هياخد سعر البيع الافتراضي.</div>';
    } else {
      html += '<div class="list">' + custPrices.map(function (x) {
        const c = D.maps.customer.get(x.partyId);
        return '<div class="list-item" style="cursor:default"><div class="main">' +
          '<div class="title">' + U.esc(c ? c.name : 'عميل') + '</div>' +
          '<div class="meta">' + U.fmtDate(x.date) + (x.note ? ' · ' + U.esc(x.note) : '') + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(x.price) + '</div></div></div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    html += '<div class="section"><div class="section-head"><h2>حركة المخزون</h2>' +
      '<button class="link" data-go="/stock?tab=moves">الكل</button></div>';
    if (!moves.length) {
      html += '<div class="card tight small muted">مفيش حركات على المنتج ده.</div>';
    } else {
      html += '<div class="list">' + moves.map(function (m) {
        const wh = D.maps.warehouse.get(m.warehouseId);
        const sign = m.qty > 0 ? 'pos' : 'neg';
        return '<div class="list-item" style="cursor:default"><div class="main">' +
          '<div class="title">' + U.esc(moveLabel(m.type)) + '</div>' +
          '<div class="meta">' + U.fmtDate(m.date) + ' · ' + U.esc(wh ? wh.name : '') + (m.note ? ' · ' + U.esc(m.note) : '') + '</div></div>' +
          '<div class="end"><div class="amt ' + sign + '"><span class="sgn">' + (m.qty > 0 ? '+' : '') + U.fmt(m.qty) + '</span></div></div></div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    el.innerHTML = html;
    bindGo(el);

    el.querySelector('[data-add-sup-price]').addEventListener('click', function () {
      priceModal('supplier', p, D);
    });
    el.querySelector('[data-add-cust-price]').addEventListener('click', function () {
      priceModal('customer', p, D);
    });
  }
};

function priceModal(kind, product, D) {
  const parties = kind === 'supplier' ? D.suppliers : D.customers;
  if (!parties.length) {
    UI.toast(kind === 'supplier' ? 'أضف مورد الأول' : 'أضف عميل الأول', 'bad');
    return;
  }
  UI.formModal({
    title: kind === 'supplier' ? 'سعر مورد للمنتج' : 'سعر عميل للمنتج',
    submit: 'حفظ السعر',
    body: UI.field({
      label: kind === 'supplier' ? 'المورد' : 'العميل', name: 'partyId', required: true,
      options: [{ value: '', label: 'اختر...' }].concat(parties.map(function (x) { return { value: x.id, label: x.name }; }))
    }) +
      UI.fieldRow(
        { label: 'السعر', name: 'price', type: 'number', inputmode: 'decimal', step: 'any', min: 0, required: true },
        { label: 'تاريخ السريان', name: 'date', type: 'date', value: U.today(), required: true }
      ) +
      UI.field({ label: 'ملاحظة', name: 'note', placeholder: 'اختياري' }) +
      '<div class="form-note">السعر التاريخي محفوظ ومش بيتغير. لو السعر اتغير، سجّل سعر جديد بتاريخ جديد.</div>',
    async onSubmit(data) {
      await Store.savePrice(kind, { productId: product.id, partyId: data.partyId, price: data.price, date: data.date, note: data.note });
      UI.toast('تم تسجيل السعر', 'ok');
      App.refresh();
    }
  });
}

function moveLabel(type) {
  return { in: 'استلام', out: 'صرف', transfer: 'تحويل', adjust: 'تسوية' }[type] || type;
}

/* ------------------------------ المخزن ------------------------------ */
Views.stock = {
  title: 'المخزن',
  async render(el, params) {
    const D = await Model.load(true);
    window.__products = D.products;
    const tab = params.query.tab === 'moves' ? 'moves' : 'balances';

    let html = UI.pageHeader('المخزن', 'الأرصدة بتتحسب من الحركات',
      '<button class="btn primary sm" data-move="in">' + I.icon('plus') + ' استلام</button>');

    html += '<div class="seg">' +
      '<button class="' + (tab === 'balances' ? 'active' : '') + '" data-tab="balances">الأرصدة</button>' +
      '<button class="' + (tab === 'moves' ? 'active' : '') + '" data-tab="moves">الحركات</button>' +
      '</div>';

    if (tab === 'balances') {
      html += '<div class="btn-row" style="margin-bottom:12px">' +
        '<button class="btn ghost sm" data-move="out">صرف</button>' +
        '<button class="btn ghost sm" data-move="transfer">تحويل</button>' +
        '<button class="btn ghost sm" data-move="adjust">تسوية</button>' +
      '</div>';
      if (!D.products.length) {
        html += '<div class="card">' + UI.empty('box', 'مفيش منتجات. أضف منتجات الأول.',
          '<button class="btn primary sm" data-go="/products/new">إضافة منتج</button>') + '</div>';
      } else {
        const rows = D.products.map(function (p) {
          return { p: p, qty: Model.stockOf(D, p.id), cost: Model.costOf(D, p.id) };
        }).sort(function (a, b) { return b.qty - a.qty; });
        const totalValue = rows.reduce(function (s, r) { return s + r.qty * r.cost; }, 0);
        html += '<div class="table-card"><div class="table-wrap"><table class="table">' +
          '<thead><tr><th>المنتج</th><th class="num">الرصيد</th><th class="num">القيمة</th></tr></thead><tbody>' +
          rows.map(function (r) {
            const min = U.num(r.p.minStock);
            const warn = min > 0 && r.qty <= min;
            return '<tr><td><div style="font-weight:700">' + U.esc(r.p.name) + '</div>' +
              (warn ? '<span class="badge bad" style="margin-top:2px">تحت الحد الأدنى</span>' : '') + '</td>' +
              '<td class="num">' + U.fmt(r.qty) + '</td>' +
              '<td class="num">' + U.fmt(r.qty * r.cost) + '</td></tr>';
          }).join('') +
          '</tbody><tfoot><tr><td>الإجمالي</td><td class="num"></td><td class="num">' + U.money(totalValue) + '</td></tr></tfoot></table></div></div>';
        html += '<div class="small muted center" style="margin-top:8px">القيمة بمتوسط تكلفة الشراء لكل منتج</div>';
      }
    } else {
      const moves = D.stockMoves.slice().sort(function (a, b) {
        const ka = a.date + ' ' + (a.createdAt || ''), kb = b.date + ' ' + (b.createdAt || '');
        return ka < kb ? 1 : -1;
      }).slice(0, 80);
      if (!moves.length) {
        html += '<div class="card">' + UI.empty('layers', 'مفيش حركات مخزن بعد.',
          '<button class="btn primary sm" data-move="in">تسجيل استلام</button>') + '</div>';
      } else {
        html += '<div class="list">' + moves.map(function (m) {
          const p = D.maps.product.get(m.productId);
          const wh = D.maps.warehouse.get(m.warehouseId);
          return '<div class="list-item" style="cursor:default">' +
            '<div class="avatar" style="background:' + (m.qty > 0 ? '#E6F4EC' : '#FCEAE8') + ';color:' + (m.qty > 0 ? '#1B7F4D' : '#B3261E') + '">' +
              I.icon(m.type === 'in' ? 'arrowIn' : (m.type === 'out' ? 'arrowOut' : (m.type === 'transfer' ? 'swap' : 'scale'))) + '</div>' +
            '<div class="main"><div class="title">' + U.esc(p ? p.name : 'منتج') + '</div>' +
            '<div class="meta">' + U.esc(moveLabel(m.type)) + ' · ' + U.esc(wh ? wh.name : '') + ' · ' + U.fmtDate(m.date) + '</div></div>' +
            '<div class="end"><div class="amt ' + (m.qty > 0 ? 'pos' : 'neg') + '"><span class="sgn">' + (m.qty > 0 ? '+' : '') + U.fmt(m.qty) + '</span></div></div>' +
          '</div>';
        }).join('') + '</div>';
        html += '<div class="small muted center" style="margin-top:8px">آخر ' + moves.length + ' حركة</div>';
      }
    }

    el.innerHTML = html;
    bindGo(el);
    el.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('/stock?tab=' + b.getAttribute('data-tab')); });
    });
    el.querySelectorAll('[data-move]').forEach(function (b) {
      b.addEventListener('click', function () { moveModal(b.getAttribute('data-move'), D); });
    });
  }
};

function moveModal(type, D) {
  if (!D.products.length) { UI.toast('أضف منتج الأول', 'bad'); return; }
  const titles = { in: 'استلام مخزون', out: 'صرف من المخزن', transfer: 'تحويل بين المخازن', adjust: 'تسوية جرد' };
  const whOpts = D.warehouses.map(function (w) { return { value: w.id, label: w.name }; });
  const prodOpts = [{ value: '', label: 'اختر الصنف' }].concat(D.products.map(function (p) { return { value: p.id, label: p.name }; }));

  let body = UI.field({ label: 'الصنف', name: 'productId', required: true, options: prodOpts });
  body += UI.field({ label: 'المخزن', name: 'warehouseId', required: true, options: whOpts });

  if (type === 'transfer') {
    body += UI.field({ label: 'إلى مخزن', name: 'toWarehouseId', required: true, options: whOpts });
    body += UI.fieldRow(
      { label: 'الكمية', name: 'qty', type: 'number', inputmode: 'decimal', step: 'any', min: 0, required: true },
      { label: 'التاريخ', name: 'date', type: 'date', value: U.today(), required: true }
    );
  } else if (type === 'adjust') {
    body += UI.fieldRow(
      { label: 'الكمية (+ أو −)', name: 'signedQty', type: 'number', inputmode: 'decimal', step: 'any', required: true, hint: 'مثال: -3 لو ناقص ٣' },
      { label: 'التاريخ', name: 'date', type: 'date', value: U.today(), required: true }
    );
  } else {
    body += UI.fieldRow(
      { label: 'الكمية', name: 'qty', type: 'number', inputmode: 'decimal', step: 'any', min: 0, required: true },
      { label: 'التاريخ', name: 'date', type: 'date', value: U.today(), required: true }
    );
    if (type === 'in') {
      body += UI.field({ label: 'سعر الوحدة', name: 'unitCost', type: 'number', inputmode: 'decimal', step: 'any', min: 0, hint: 'يدخل في متوسط التكلفة' });
    }
  }
  body += UI.field({ label: 'ملاحظة', name: 'note', placeholder: type === 'adjust' ? 'سبب التسوية (مطلوب)' : 'اختياري' });

  UI.formModal({
    title: titles[type],
    submit: 'تسجيل الحركة',
    body: body,
    async onSubmit(data) {
      await Store.manualMove({
        type: type, productId: data.productId, warehouseId: data.warehouseId,
        toWarehouseId: data.toWarehouseId, qty: data.qty, signedQty: data.signedQty,
        unitCost: data.unitCost, date: data.date, note: data.note
      });
      UI.toast('تم تسجيل الحركة', 'ok');
      App.refresh();
    }
  });
}

function bindGo(root) {
  root.querySelectorAll('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () { App.go(b.getAttribute('data-go')); });
  });
}
