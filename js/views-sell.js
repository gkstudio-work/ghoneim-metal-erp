'use strict';

/* =========================================================
   Views — العملاء / أوامر البيع / التسليم / الفواتير
   ========================================================= */

/* ------------------------------ العملاء ------------------------------ */
Views.customers = {
  title: 'العملاء',
  async render(el) {
    const D = await Model.load(true);
    let html = UI.pageHeader('العملاء', U.count(D.customers.length, 'عميل', 'عملاء'),
      '<button class="btn primary sm" data-go="/customers/new">' + I.icon('plus') + ' جديد</button>');
    if (!D.customers.length) {
      html += '<div class="card">' + UI.empty('users', 'مفيش عملاء. أضف العميل الأول وابدأ أوامر البيع.',
        '<button class="btn primary sm" data-go="/customers/new">إضافة عميل</button>') + '</div>';
    } else {
      html += '<div class="list">' + D.customers.map(function (c) {
        const bal = Model.customerBalance(D, c.id);
        return '<button class="list-item" data-go="/customers/' + c.id + '">' +
          '<div class="avatar">' + U.esc(U.initials(c.name)) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(c.name) + '</div>' +
          '<div class="meta">' + U.esc(c.company || c.phone || '') + '</div></div>' +
          '<div class="end"><div class="amt ' + (bal > 0 ? 'pos' : (bal < 0 ? 'neg' : '')) + '">' + U.money(bal) + '</div>' +
          '<div class="tiny muted">' + (bal > 0 ? 'مستحق عليه' : 'مسدد') + '</div></div></button>';
      }).join('') + '</div>';
    }
    el.innerHTML = html;
    bindGo(el);
  }
};

Views.customerNew = {
  title: 'عميل جديد',
  async render(el) {
    el.innerHTML = partyFormHtml('customer', null);
    bindPartyForm(el, 'customer', null);
  }
};

Views.customerEdit = {
  title: 'تعديل عميل',
  async render(el, params) {
    const D = await Model.load(true);
    const c = D.maps.customer.get(params.id);
    if (!c) { el.innerHTML = UI.empty('users', 'العميل غير موجود'); return; }
    el.innerHTML = partyFormHtml('customer', c);
    bindPartyForm(el, 'customer', c);
  }
};

Views.customerDetail = {
  title: 'عميل',
  async render(el, params) {
    const D = await Model.load(true);
    window.__products = D.products;
    const c = D.maps.customer.get(params.id);
    if (!c) { el.innerHTML = UI.empty('users', 'العميل غير موجود'); return; }

    const sales = Model.customerSales(D, c.id);
    const paid = Model.customerPaid(D, c.id);
    const bal = sales - paid;
    const ledger = Model.customerLedger(D, c.id).slice().reverse();
    const orders = D.orders.filter(function (o) { return o.customerId === c.id; })
      .sort(function (a, b) { return (a.date + a.number) < (b.date + b.number) ? 1 : -1; }).slice(0, 5);

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(c.name) + '</h2>' +
      '<div class="small muted">' + U.esc(c.company || '') + (c.company && c.phone ? ' · ' : '') + U.esc(c.phone || '') + '</div></div>' +
      '<button class="icon-btn dark" data-go="/customers/' + c.id + '/edit">' + I.icon('edit') + '</button></div>' +
      '<div class="divider"></div>' +
      '<div class="kv"><span class="k">إجمالي المبيعات</span><span class="v">' + U.money(sales) + '</span></div>' +
      '<div class="kv"><span class="k">إجمالي المحصّل</span><span class="v">' + U.money(paid) + '</span></div>' +
      '<div class="kv"><span class="k">المستحق على العميل</span><span class="v" style="color:' + (bal > 0 ? '#B3261E' : '#1B7F4D') + '">' + U.money(bal) + '</span></div>' +
      (c.address ? '<div class="divider"></div><div class="small muted">' + U.esc(c.address) + '</div>' : '') +
    '</div>';

    html += '<div class="section" style="margin-top:12px"><div class="btn-row">' +
      '<button class="btn primary sm" data-new-order>أمر بيع</button>' +
      '<button class="btn ghost sm" data-new-receipt>تحصيل</button>' +
    '</div></div>';

    if (orders.length) {
      html += '<div class="section"><div class="section-head"><h2>أوامر البيع</h2></div><div class="list">' +
        orders.map(function (o) {
          return '<button class="list-item" data-go="/orders/' + o.id + '">' +
            '<div class="main"><div class="title">' + U.esc(o.number) + '</div>' +
            '<div class="meta">' + U.fmtDate(o.date) + ' · ' + U.money(Model.linesTotal(o.lines, o.discount)) + '</div></div>' +
            '<div class="end">' + UI.statusBadge(Model.orderStatus(D, o)) + '</div></button>';
        }).join('') + '</div></div>';
    }

    html += '<div class="section"><div class="section-head"><h2>كشف الحساب</h2></div>';
    if (!ledger.length) {
      html += '<div class="card tight small muted">مفيش حركات على العميل.</div>';
    } else {
      html += '<div class="list">' + ledger.map(function (r) {
        return '<div class="list-item" style="cursor:default"><div class="main">' +
          '<div class="title">' + U.esc(r.kind) + ' ' + U.esc(r.ref) + '</div>' +
          '<div class="meta">' + U.fmtDate(r.date) + ' · ' + U.esc(r.desc) + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(r.debit > 0 ? r.debit : r.credit) + '</div>' +
          '<div class="tiny muted">الرصيد ' + U.fmt(r.balance) + '</div></div></div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    el.innerHTML = html;
    bindGo(el);
    el.querySelector('[data-new-order]').addEventListener('click', function () {
      App.go('/orders/new?customer=' + c.id);
    });
    el.querySelector('[data-new-receipt]').addEventListener('click', function () {
      App.go('/payments/new?type=receipt&party=customer&partyId=' + c.id);
    });
  }
};

/* ------------------------------ أوامر البيع ------------------------------ */
Views.orders = {
  title: 'أوامر البيع',
  async render(el) {
    const D = await Model.load(true);
    let html = UI.pageHeader('أوامر البيع', U.count(D.orders.length, 'أمر', 'أوامر'),
      '<button class="btn primary sm" data-go="/orders/new">' + I.icon('plus') + ' جديد</button>');
    if (!D.orders.length) {
      html += '<div class="card">' + UI.empty('file', 'مفيش أوامر بيع. اعمل أمر لعميل، وسلّمه على مراحل، وكل تسليم بيعمل فاتورة.',
        '<button class="btn primary sm" data-go="/orders/new">أمر بيع جديد</button>') + '</div>';
    } else {
      const rows = D.orders.slice().sort(function (a, b) {
        return (a.date + a.number) < (b.date + b.number) ? 1 : -1;
      });
      html += '<div class="list">' + rows.map(function (o) {
        const c = D.maps.customer.get(o.customerId);
        return '<button class="list-item" data-go="/orders/' + o.id + '">' +
          '<div class="avatar">' + U.esc(U.initials(c ? c.name : '؟')) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(c ? c.name : 'عميل') + '</div>' +
          '<div class="meta">' + U.esc(o.number) + ' · ' + U.fmtDate(o.date) + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(Model.linesTotal(o.lines, o.discount)) + '</div>' +
          '<div class="tiny" style="margin-top:3px">' + UI.statusBadge(Model.orderStatus(D, o)) + '</div></div></button>';
      }).join('') + '</div>';
    }
    el.innerHTML = html;
    bindGo(el);
  }
};

Views.orderNew = {
  title: 'أمر بيع جديد',
  async render(el, params) {
    const D = await Model.load(true);
    window.__products = D.products;
    if (!D.customers.length) {
      el.innerHTML = '<div class="card">' + UI.empty('users', 'محتاج تضيف عميل الأول.',
        '<button class="btn primary sm" data-go="/customers/new">إضافة عميل</button>') + '</div>';
      bindGo(el);
      return;
    }
    if (!D.products.length) {
      el.innerHTML = '<div class="card">' + UI.empty('box', 'محتاج تضيف منتجات الأول.',
        '<button class="btn primary sm" data-go="/products/new">إضافة منتج</button>') + '</div>';
      bindGo(el);
      return;
    }

    const preselect = params.query.customer || '';
    const custOpts = [{ value: '', label: 'اختر العميل' }].concat(D.customers.map(function (c) {
      return { value: c.id, label: c.name };
    }));

    let html = '<div class="card">';
    html += UI.field({ label: 'العميل', name: 'customerId', required: true, options: custOpts, value: preselect });
    html += UI.field({ label: 'تاريخ الأمر', name: 'date', type: 'date', value: U.today(), required: true });
    html += '</div>';

    html += '<div class="card" style="margin-top:10px">' + UI.linesEditor({
      products: D.products,
      priceMap: buildPriceMap(D, 'customer', preselect),
      title: 'أصناف الأمر',
      priceHint: 'سعر البيع'
    }) + '</div>';

    html += '<div class="card" style="margin-top:10px">' +
      UI.field({ label: 'خصم على الأمر', name: 'discount', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: 0 }) +
      UI.field({ label: 'ملاحظات', name: 'notes', type: 'textarea' }) +
      '</div>';

    html += '<div class="sticky-save"><button class="btn primary block" id="saveOrder">حفظ أمر البيع</button></div>';

    el.innerHTML = html;
    bindGo(el);

    const custSelect = el.querySelector('[name=customerId]');
    custSelect.addEventListener('change', function () {
      const container = el.querySelector('[data-lines]');
      const map = buildPriceMap(D, 'customer', custSelect.value);
      container.setAttribute('data-price-map', JSON.stringify(map));
      container.querySelectorAll('[data-line]').forEach(function (row) {
        const pid = row.querySelector('[data-f=productId]').value;
        if (pid && map[pid] != null) row.querySelector('[data-f=price]').value = map[pid];
      });
      UI.recalc(container);
    });

    el.querySelector('#saveOrder').addEventListener('click', async function () {
      const data = {};
      el.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      const lines = UI.readLines(el.querySelector('[data-lines]'));
      try {
        const rec = await Store.saveOrder({
          customerId: data.customerId, date: data.date, lines: lines,
          discount: data.discount, notes: data.notes
        });
        UI.toast('تم حفظ الأمر', 'ok');
        App.go('/orders/' + rec.id);
      } catch (e) {
        UI.toast(e.message || 'حصل خطأ', 'bad');
      }
    });
  }
};

Views.orderDetail = {
  title: 'أمر بيع',
  async render(el, params) {
    const D = await Model.load(true);
    window.__products = D.products;
    const o = D.orders.find(function (x) { return x.id === params.id; });
    if (!o) { el.innerHTML = UI.empty('file', 'الأمر غير موجود'); return; }
    const c = D.maps.customer.get(o.customerId);
    const status = Model.orderStatus(D, o);
    const del = Model.deliveredQty(D, o.id);
    const deliveries = D.deliveries.filter(function (x) { return x.orderId === o.id; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    const invoices = D.invoices.filter(function (x) { return x.orderId === o.id; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; });

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(o.number) + '</h2>' +
      '<div class="small muted">' + U.esc(c ? c.name : 'عميل') + ' · ' + U.fmtDate(o.date) + '</div></div>' +
      UI.statusBadge(status) + '</div></div>';

    html += '<div class="card" style="margin-top:10px"><div class="table-wrap"><table class="table">' +
      '<thead><tr><th>الصنف</th><th class="num">مطلوب</th><th class="num">اتسلّم</th><th class="num">متبقي</th></tr></thead><tbody>' +
      (o.lines || []).map(function (l) {
        const pr = D.maps.product.get(l.productId);
        const done = del.get(l.productId) || 0;
        const rem = Math.max(0, U.num(l.qty) - done);
        return '<tr><td><div style="font-weight:700">' + U.esc(pr ? pr.name : 'منتج') + '</div>' +
          '<div class="tiny muted">' + U.money(l.price) + ' / ' + U.esc(pr && pr.unit ? pr.unit : 'قطعة') + '</div></td>' +
          '<td class="num">' + U.fmt(l.qty) + '</td>' +
          '<td class="num">' + U.fmt(done) + '</td>' +
          '<td class="num">' + U.fmt(rem) + '</td></tr>';
      }).join('') +
      '</tbody><tfoot>' +
      (U.num(o.discount) ? '<tr><td colspan="3">خصم</td><td class="num">-' + U.fmt(o.discount) + '</td></tr>' : '') +
      '<tr><td colspan="3">إجمالي الأمر</td><td class="num">' + U.money(Model.linesTotal(o.lines, o.discount)) + '</td></tr>' +
      '</tfoot></table></div></div>';

    if (o.notes) html += '<div class="card note" style="margin-top:10px">' + U.esc(o.notes) + '</div>';

    html += '<div class="section" style="margin-top:12px"><div class="btn-row">';
    if (status !== 'done') {
      html += '<button class="btn primary" id="deliverBtn">' + I.icon('truck') + ' تسليم</button>';
    }
    if (status === 'open') {
      html += '<button class="btn ghost" id="editOrder">تعديل</button>';
      html += '<button class="btn danger" id="deleteOrder">حذف</button>';
    }
    html += '</div></div>';

    if (deliveries.length) {
      html += '<div class="section"><div class="section-head"><h2>التسليمات والفواتير</h2></div><div class="list">' +
        deliveries.map(function (d) {
          const inv = invoices.find(function (i) { return i.deliveryId === d.id; });
          return '<button class="list-item" ' + (inv ? 'data-go="/invoices/' + inv.id + '"' : 'style="cursor:default"') + '>' +
            '<div class="avatar">' + I.icon('truck') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(d.number) + (inv ? ' · فاتورة ' + U.esc(inv.number) : '') + '</div>' +
            '<div class="meta">' + U.fmtDate(d.date) + ' · ' + d.lines.length + ' صنف</div></div>' +
            '<div class="end"><div class="amt">' + U.money(Model.deliveryTotal(d)) + '</div></div></button>';
        }).join('') + '</div></div>';
    }

    el.innerHTML = html;
    bindGo(el);

    const dbtn = el.querySelector('#deliverBtn');
    if (dbtn) dbtn.addEventListener('click', function () { deliverModal(o, D); });

    const ebtn = el.querySelector('#editOrder');
    if (ebtn) ebtn.addEventListener('click', function () { App.go('/orders/' + o.id + '/edit'); });

    const xbtn = el.querySelector('#deleteOrder');
    if (xbtn) {
      xbtn.addEventListener('click', function () {
        UI.confirm({ title: 'حذف الأمر', message: 'الأمر هيتحذف نهائيًا.', ok: 'حذف', danger: true })
          .then(async function (ok) {
            if (!ok) return;
            await DB.del('orders', o.id);
            Model.invalidate();
            UI.toast('تم الحذف', 'ok');
            App.go('/orders');
          });
      });
    }
  }
};

Views.orderEdit = {
  title: 'تعديل أمر بيع',
  async render(el, params) {
    const D = await Model.load(true);
    window.__products = D.products;
    const o = D.orders.find(function (x) { return x.id === params.id; });
    if (!o) { el.innerHTML = UI.empty('file', 'الأمر غير موجود'); return; }
    if (Model.orderStatus(D, o) !== 'open') {
      el.innerHTML = '<div class="card">' + UI.empty('alert', 'الأمر اتسلّم منه — مينفعش يتعدل. اعمل أمر جديد أو كمّل التسليم.') + '</div>';
      return;
    }

    const custOpts = D.customers.map(function (c) { return { value: c.id, label: c.name }; });
    let html = '<div class="card">';
    html += UI.field({ label: 'العميل', name: 'customerId', required: true, options: custOpts, value: o.customerId });
    html += UI.field({ label: 'تاريخ الأمر', name: 'date', type: 'date', value: o.date, required: true });
    html += '</div>';
    html += '<div class="card" style="margin-top:10px">' + UI.linesEditor({
      products: D.products, priceMap: buildPriceMap(D, 'customer', o.customerId),
      lines: o.lines, title: 'أصناف الأمر', priceHint: 'سعر البيع'
    }) + '</div>';
    html += '<div class="card" style="margin-top:10px">' +
      UI.field({ label: 'خصم على الأمر', name: 'discount', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: o.discount || 0 }) +
      UI.field({ label: 'ملاحظات', name: 'notes', type: 'textarea', value: o.notes }) + '</div>';
    html += '<div class="sticky-save"><button class="btn primary block" id="saveOrder">حفظ التعديلات</button></div>';

    el.innerHTML = html;
    bindGo(el);
    UI.recalc(el.querySelector('[data-lines]'));

    el.querySelector('#saveOrder').addEventListener('click', async function () {
      const data = {};
      el.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      const lines = UI.readLines(el.querySelector('[data-lines]'));
      try {
        await Store.saveOrder({
          customerId: data.customerId, date: data.date, lines: lines,
          discount: data.discount, notes: data.notes
        }, o.id);
        UI.toast('تم الحفظ', 'ok');
        App.go('/orders/' + o.id);
      } catch (e) { UI.toast(e.message || 'حصل خطأ', 'bad'); }
    });
  }
};

/* ---------- مودال التسليم ---------- */
function deliverModal(order, D) {
  const remaining = Model.orderRemaining(D, order);
  if (!remaining.length) { UI.toast('الأمر اتسلّم بالكامل', 'bad'); return; }
  const wh = Store.defaultWarehouse(D);
  const whOpts = D.warehouses.map(function (w) { return { value: w.id, label: w.name }; });

  let rows = '';
  remaining.forEach(function (r) {
    const p = D.maps.product.get(r.productId);
    const avail = Model.stockOf(D, r.productId, wh.id);
    rows += '<div class="line-row" data-dline data-product="' + U.esc(r.productId) + '" data-price="' + r.price + '">' +
      '<div style="padding:0 4px"><div style="font-weight:700;font-size:13px">' + U.esc(p ? p.name : 'منتج') + '</div>' +
      '<div class="tiny muted">متبقي ' + U.fmt(r.qty) + ' · متاح ' + U.fmt(avail) + '</div></div>' +
      '<input data-f="qty" type="number" inputmode="decimal" min="0" step="any" value="' + Math.min(r.qty, Math.max(0, avail)) + '">' +
      '<div class="tiny muted center">' + U.money(r.price) + '</div>' +
      '<div></div>' +
    '</div>';
  });

  UI.formModal({
    title: 'تسليم من ' + order.number,
    submit: 'تسجيل التسليم',
    body: UI.field({ label: 'المخزن', name: 'warehouseId', required: true, options: whOpts, value: wh.id }) +
      UI.field({ label: 'تاريخ التسليم', name: 'date', type: 'date', value: U.today(), required: true }) +
      '<div class="lines-head"><span class="small muted">الكميات المسلّمة</span><span class="small muted">السعر</span></div>' +
      rows +
      UI.field({ label: 'ملاحظات', name: 'notes', placeholder: 'اختياري' }) +
      '<div class="form-note">التسليم بيعمل فاتورة تلقائيًا وبيخصم من المخزون. ممنوع تسليم أكتر من المتاح.</div>',
    async onSubmit(data) {
      const lines = [];
      document.querySelectorAll('[data-dline]').forEach(function (row) {
        const qty = U.num(row.querySelector('[data-f=qty]').value);
        if (qty > 0) {
          lines.push({
            productId: row.getAttribute('data-product'),
            qty: qty,
            price: U.num(row.getAttribute('data-price'))
          });
        }
      });
      await Store.deliverOrder(order.id, {
        warehouseId: data.warehouseId, date: data.date, notes: data.notes, lines: lines
      });
      UI.toast('تم التسليم وإصدار الفاتورة', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ الفاتورة ------------------------------ */
Views.invoiceDetail = {
  title: 'فاتورة',
  async render(el, params) {
    const D = await Model.load(true);
    const inv = D.invoices.find(function (x) { return x.id === params.id; });
    if (!inv) { el.innerHTML = UI.empty('receipt', 'الفاتورة غير موجودة'); return; }
    const c = D.maps.customer.get(inv.customerId);
    const total = Model.invoiceTotal(inv);

    let html = '<div class="card">' +
      '<div class="row between"><div><div class="tiny muted">فاتورة بيع</div>' +
      '<h2 style="font-size:20px;font-weight:800">' + U.esc(inv.number) + '</h2>' +
      '<div class="small muted">' + U.esc(c ? c.name : 'عميل') + ' · ' + U.fmtDate(inv.date) + '</div></div>' +
      '<div style="text-align:left"><div class="tiny muted">الإجمالي</div>' +
      '<div style="font-size:18px;font-weight:800">' + U.money(total) + '</div></div></div></div>';

    html += '<div class="card" style="margin-top:10px"><div class="table-wrap"><table class="table">' +
      '<thead><tr><th>الصنف</th><th class="num">كمية</th><th class="num">سعر</th><th class="num">إجمالي</th></tr></thead><tbody>' +
      inv.lines.map(function (l) {
        const p = D.maps.product.get(l.productId);
        return '<tr><td>' + U.esc(p ? p.name : 'منتج') + '</td><td class="num">' + U.fmt(l.qty) + '</td>' +
          '<td class="num">' + U.fmt(l.price) + '</td><td class="num">' + U.fmt(U.num(l.qty) * U.num(l.price)) + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';

    html += '<div class="section" style="margin-top:12px"><div class="btn-row">' +
      '<button class="btn ghost" data-go="/orders/' + inv.orderId + '">أمر البيع</button>' +
      '<button class="btn primary" id="printBtn">طباعة</button></div></div>';

    el.innerHTML = html;
    bindGo(el);
    el.querySelector('#printBtn').addEventListener('click', function () { window.print(); });
  }
};
