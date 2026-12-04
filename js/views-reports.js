'use strict';

/* =========================================================
   Views — التقارير
   ========================================================= */
Views.reports = {
  title: 'التقارير',
  async render(el, params) {
    const D = await Model.load(true);
    const period = params.query.period === 'all' ? 'all' : (params.query.period || U.today().slice(0, 7));
    const p = period === 'all' ? null : period;

    const profit = Model.profit(D, p);
    const custRows = D.customers.map(function (c) {
      return { name: c.name, sales: Model.customerSales(D, c.id), paid: Model.customerPaid(D, c.id), bal: Model.customerBalance(D, c.id) };
    }).sort(function (a, b) { return b.bal - a.bal; });
    const supRows = D.suppliers.map(function (s) {
      return { name: s.name, total: Model.supplierPurchases(D, s.id), paid: Model.supplierPaid(D, s.id), bal: Model.supplierBalance(D, s.id) };
    }).sort(function (a, b) { return b.bal - a.bal; });
    const stockRows = D.products.map(function (pr) {
      const qty = Model.stockOf(D, pr.id);
      const cost = Model.costOf(D, pr.id);
      return { name: pr.name, qty: qty, cost: cost, value: qty * cost, min: U.num(pr.minStock) };
    }).sort(function (a, b) { return b.value - a.value; });

    const periods = [{ value: 'all', label: 'كل الفترات' }].concat(U.monthOptions(12));

    let html = UI.pageHeader('التقارير', 'أرقام محسوبة من الحركات والمستندات', '');

    html += '<div class="card">' +
      UI.field({ label: 'الفترة', name: 'period', options: periods, value: period }) +
      '<div class="grid2" style="margin-top:4px">' +
        statCard('المبيعات', U.money(profit.sales), profit.invoices + ' فاتورة') +
        statCard('تكلفة البضاعة', U.money(profit.cogs), 'بمتوسط التكلفة') +
        statCard('مجمل الربح', U.money(profit.gross), '') +
        statCard('صافي الربح المبسط', U.money(profit.net), 'بعد المصروفات') +
      '</div>' +
      '<div class="divider"></div>' +
      '<div class="kv"><span class="k">المصروفات العمومية</span><span class="v">' + U.money(profit.expenses) + '</span></div>' +
      '<div class="kv"><span class="k">المحصّل من العملاء</span><span class="v">' + U.money(profit.receipts) + '</span></div>' +
      '<div class="tiny muted" style="margin-top:8px">صافي الربح = المبيعات − تكلفة البضاعة المسلّمة − المصروفات العمومية.</div>' +
    '</div>';

    /* أرصدة العملاء */
    html += '<div class="section" style="margin-top:14px"><div class="section-head"><h2>أرصدة العملاء</h2>' +
      '<button class="link" data-csv="customers">CSV</button></div>' +
      '<div class="table-card"><div class="table-wrap"><table class="table">' +
      '<thead><tr><th>العميل</th><th class="num">مبيعات</th><th class="num">محصّل</th><th class="num">رصيد</th></tr></thead><tbody>' +
      (custRows.length ? custRows.map(function (r) {
        return '<tr><td>' + U.esc(r.name) + '</td><td class="num">' + U.fmt(r.sales) + '</td>' +
          '<td class="num">' + U.fmt(r.paid) + '</td><td class="num"' +
          (r.bal > 0 ? ' style="color:#B3261E;font-weight:700"' : '') + '>' + U.fmt(r.bal) + '</td></tr>';
      }).join('') : '<tr><td colspan="4" class="muted center">مفيش عملاء</td></tr>') +
      '</tbody><tfoot><tr><td>الإجمالي</td><td class="num">' + U.fmt(custRows.reduce(function (s, r) { return s + r.sales; }, 0)) + '</td>' +
      '<td class="num">' + U.fmt(custRows.reduce(function (s, r) { return s + r.paid; }, 0)) + '</td>' +
      '<td class="num">' + U.fmt(custRows.reduce(function (s, r) { return s + r.bal; }, 0)) + '</td></tr></tfoot></table></div></div></div>';

    /* أرصدة الموردين */
    html += '<div class="section"><div class="section-head"><h2>أرصدة الموردين</h2>' +
      '<button class="link" data-csv="suppliers">CSV</button></div>' +
      '<div class="table-card"><div class="table-wrap"><table class="table">' +
      '<thead><tr><th>المورد</th><th class="num">مشتريات</th><th class="num">مدفوع</th><th class="num">مستحق</th></tr></thead><tbody>' +
      (supRows.length ? supRows.map(function (r) {
        return '<tr><td>' + U.esc(r.name) + '</td><td class="num">' + U.fmt(r.total) + '</td>' +
          '<td class="num">' + U.fmt(r.paid) + '</td><td class="num"' +
          (r.bal > 0 ? ' style="color:#B3261E;font-weight:700"' : '') + '>' + U.fmt(r.bal) + '</td></tr>';
      }).join('') : '<tr><td colspan="4" class="muted center">مفيش موردين</td></tr>') +
      '</tbody><tfoot><tr><td>الإجمالي</td><td class="num">' + U.fmt(supRows.reduce(function (s, r) { return s + r.total; }, 0)) + '</td>' +
      '<td class="num">' + U.fmt(supRows.reduce(function (s, r) { return s + r.paid; }, 0)) + '</td>' +
      '<td class="num">' + U.fmt(supRows.reduce(function (s, r) { return s + r.bal; }, 0)) + '</td></tr></tfoot></table></div></div></div>';

    /* المخزون */
    html += '<div class="section"><div class="section-head"><h2>المخزون وقيمته</h2>' +
      '<button class="link" data-csv="stock">CSV</button></div>' +
      '<div class="table-card"><div class="table-wrap"><table class="table">' +
      '<thead><tr><th>الصنف</th><th class="num">رصيد</th><th class="num">تكلفة</th><th class="num">قيمة</th></tr></thead><tbody>' +
      (stockRows.length ? stockRows.map(function (r) {
        return '<tr><td>' + U.esc(r.name) +
          (r.min > 0 && r.qty <= r.min ? ' <span class="badge bad">منخفض</span>' : '') + '</td>' +
          '<td class="num">' + U.fmt(r.qty) + '</td><td class="num">' + U.fmt(r.cost) + '</td>' +
          '<td class="num">' + U.fmt(r.value) + '</td></tr>';
      }).join('') : '<tr><td colspan="4" class="muted center">مفيش منتجات</td></tr>') +
      '</tbody><tfoot><tr><td>الإجمالي</td><td class="num"></td><td class="num"></td>' +
      '<td class="num">' + U.fmt(stockRows.reduce(function (s, r) { return s + r.value; }, 0)) + '</td></tr></tfoot></table></div></div></div>';

    /* حركة الخزنة */
    html += '<div class="section"><div class="section-head"><h2>حركة الخزنة والبنك</h2>' +
      '<button class="link" data-csv="cash">CSV</button></div>' +
      '<div class="table-card"><div class="table-wrap"><table class="table">' +
      '<thead><tr><th>الحساب</th><th class="num">افتتاحي</th><th class="num">وارد</th><th class="num">صادر</th><th class="num">الرصيد</th></tr></thead><tbody>' +
      D.accounts.map(function (a) {
        const inSum = D.payments.filter(function (x) { return x.accountId === a.id && x.type === 'receipt'; })
          .reduce(function (s, x) { return s + U.num(x.amount); }, 0);
        const outSum = D.payments.filter(function (x) { return x.accountId === a.id && x.type === 'payment'; })
          .reduce(function (s, x) { return s + U.num(x.amount); }, 0);
        return '<tr><td>' + U.esc(a.name) + '</td><td class="num">' + U.fmt(a.openingBalance) + '</td>' +
          '<td class="num">' + U.fmt(inSum) + '</td><td class="num">' + U.fmt(outSum) + '</td>' +
          '<td class="num" style="font-weight:700">' + U.fmt(Model.accountBalance(D, a.id)) + '</td></tr>';
      }).join('') +
      '</tbody></table></div></div></div>';

    el.innerHTML = html;

    el.querySelector('[name=period]').addEventListener('change', function (e) {
      App.go('/reports?period=' + e.target.value);
    });

    el.querySelectorAll('[data-csv]').forEach(function (b) {
      b.addEventListener('click', function () {
        const kind = b.getAttribute('data-csv');
        if (kind === 'customers') {
          const rows = [['العميل', 'المبيعات', 'المحصل', 'الرصيد']];
          custRows.forEach(function (r) { rows.push([r.name, U.fmt(r.sales), U.fmt(r.paid), U.fmt(r.bal)]); });
          U.downloadCsv('customers-balances.csv', rows);
        } else if (kind === 'suppliers') {
          const rows = [['المورد', 'المشتريات', 'المدفوع', 'المستحق']];
          supRows.forEach(function (r) { rows.push([r.name, U.fmt(r.total), U.fmt(r.paid), U.fmt(r.bal)]); });
          U.downloadCsv('suppliers-balances.csv', rows);
        } else if (kind === 'stock') {
          const rows = [['الصنف', 'الرصيد', 'التكلفة', 'القيمة']];
          stockRows.forEach(function (r) { rows.push([r.name, U.fmt(r.qty), U.fmt(r.cost), U.fmt(r.value)]); });
          U.downloadCsv('stock-value.csv', rows);
        } else {
          const rows = [['الحساب', 'الافتتاحي', 'الوارد', 'الصادر', 'الرصيد']];
          D.accounts.forEach(function (a) {
            const inSum = D.payments.filter(function (x) { return x.accountId === a.id && x.type === 'receipt'; })
              .reduce(function (s, x) { return s + U.num(x.amount); }, 0);
            const outSum = D.payments.filter(function (x) { return x.accountId === a.id && x.type === 'payment'; })
              .reduce(function (s, x) { return s + U.num(x.amount); }, 0);
            rows.push([a.name, U.fmt(a.openingBalance), U.fmt(inSum), U.fmt(outSum), U.fmt(Model.accountBalance(D, a.id))]);
          });
          U.downloadCsv('cash-movement.csv', rows);
        }
        UI.toast('تم تصدير الملف', 'ok');
      });
    });
  }
};
