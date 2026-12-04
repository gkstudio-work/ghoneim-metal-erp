'use strict';

/* =========================================================
   Views — الدفعات والخزنة والبنك
   ========================================================= */

Views.payments = {
  title: 'الدفعات',
  async render(el, params) {
    const D = await Model.load(true);
    const tab = params.query.tab || 'all';

    let html = UI.pageHeader('الدفعات والخزنة', 'قبض وصرف وأرصدة',
      '<button class="btn primary sm" data-go="/payments/new?type=receipt">' + I.icon('plus') + ' قبض</button>');

    html += '<div class="seg">' +
      '<button class="' + (tab === 'all' ? 'active' : '') + '" data-tab="all">الكل</button>' +
      '<button class="' + (tab === 'receipt' ? 'active' : '') + '" data-tab="receipt">قبض</button>' +
      '<button class="' + (tab === 'payment' ? 'active' : '') + '" data-tab="payment">صرف</button>' +
      '<button class="' + (tab === 'accounts' ? 'active' : '') + '" data-tab="accounts">الخزائن</button>' +
    '</div>';

    if (tab === 'accounts') {
      html += '<div class="grid2">' + D.accounts.map(function (a) {
        const bal = Model.accountBalance(D, a.id);
        return '<button class="stat" style="text-align:right;border:1px solid var(--line)" data-go="/accounts/' + a.id + '">' +
          '<div class="label">' + I.icon(a.type === 'bank' ? 'bank' : 'wallet') + ' ' + U.esc(a.type === 'bank' ? 'بنك' : 'خزنة') + '</div>' +
          '<div class="value' + (bal < 0 ? ' neg' : '') + '">' + U.money(bal) + '</div>' +
          '<div class="note">' + U.esc(a.name) + '</div></button>';
      }).join('') + '</div>';
      html += '<div class="section" style="margin-top:12px"><button class="btn ghost block" id="addAccount">' +
        I.icon('plus') + ' إضافة خزنة أو بنك</button></div>';
      html += '<div class="section"><div class="card tight"><div class="kv"><span class="k">إجمالي الخزنة والبنك</span>' +
        '<span class="v">' + U.money(Model.cashTotal(D)) + '</span></div></div></div>';
    } else {
      let rows = D.payments.slice();
      if (tab !== 'all') rows = rows.filter(function (p) { return p.type === tab; });
      rows.sort(function (a, b) { return (a.date + a.number) < (b.date + b.number) ? 1 : -1; });

      html += '<div class="section" style="margin-bottom:12px"><div class="grid2">' +
        statCard('إجمالي المقبوض', U.money(D.payments.filter(function (p) { return p.type === 'receipt'; })
          .reduce(function (s, p) { return s + U.num(p.amount); }, 0)), 'كل الفترات') +
        statCard('إجمالي المصروف', U.money(D.payments.filter(function (p) { return p.type === 'payment'; })
          .reduce(function (s, p) { return s + U.num(p.amount); }, 0)), 'كل الفترات') +
      '</div></div>';

      if (!rows.length) {
        html += '<div class="card">' + UI.empty('wallet', 'مفيش حركات دفع. سجّل قبض من عميل أو صرف لمورد.',
          '<button class="btn primary sm" data-go="/payments/new?type=receipt">تسجيل قبض</button>') + '</div>';
      } else {
        html += '<div class="list">' + rows.slice(0, 100).map(function (p) {
          const acc = D.maps.account.get(p.accountId);
          const isIn = p.type === 'receipt';
          return '<div class="list-item" style="cursor:default">' +
            '<div class="avatar" style="background:' + (isIn ? '#E6F4EC' : '#FCEAE8') + ';color:' + (isIn ? '#1B7F4D' : '#B3261E') + '">' +
              I.icon(isIn ? 'arrowIn' : 'arrowOut') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(p.partyName || (p.partyType === 'general' ? 'مصروف' : (isIn ? 'قبض' : 'دفعة'))) + '</div>' +
            '<div class="meta">' + U.esc(p.number) + ' · ' + U.fmtDate(p.date) + ' · ' + U.esc(acc ? acc.name : '') + '</div></div>' +
            '<div class="end"><div class="amt ' + (isIn ? 'pos' : 'neg') + '"><span class="sgn">' + (isIn ? '+' : '−') + U.fmt(p.amount) + '</span></div>' +
            '<div class="tiny muted">' + U.esc(p.note || '') + '</div></div></div>';
        }).join('') + '</div>';
      }
    }

    el.innerHTML = html;
    bindGo(el);
    el.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('/payments?tab=' + b.getAttribute('data-tab')); });
    });
    const addAcc = el.querySelector('#addAccount');
    if (addAcc) {
      addAcc.addEventListener('click', function () {
        UI.formModal({
          title: 'حساب جديد',
          submit: 'إضافة',
          body: UI.field({ label: 'الاسم', name: 'name', required: true, placeholder: 'مثال: خزنة المصنع' }) +
            UI.field({ label: 'النوع', name: 'type', options: [{ value: 'cash', label: 'خزنة' }, { value: 'bank', label: 'بنك' }] }) +
            UI.field({ label: 'رصيد افتتاحي', name: 'openingBalance', type: 'number', inputmode: 'decimal', step: 'any', value: 0 }),
          async onSubmit(data) {
            await DB.put('accounts', {
              id: DB.uid(), name: data.name, type: data.type,
              openingBalance: U.num(data.openingBalance), createdAt: new Date().toISOString()
            });
            Model.invalidate();
            UI.toast('تمت إضافة الحساب', 'ok');
            App.refresh();
          }
        });
      });
    }
  }
};

Views.paymentNew = {
  title: 'حركة دفع',
  async render(el, params) {
    const D = await Model.load(true);
    const type = params.query.type === 'payment' ? 'payment' : 'receipt';
    const isReceipt = type === 'receipt';

    let partyType = params.query.party || (isReceipt ? 'customer' : 'supplier');
    const preselect = params.query.partyId || '';

    const accOpts = D.accounts.map(function (a) { return { value: a.id, label: a.name }; });
    if (!accOpts.length) {
      el.innerHTML = '<div class="card">' + UI.empty('wallet', 'مفيش خزنة معرّفة.') + '</div>';
      return;
    }

    const partyOptions = isReceipt
      ? [{ value: 'customer', label: 'عميل' }, { value: 'general', label: 'أخرى' }]
      : [{ value: 'supplier', label: 'مورد' }, { value: 'general', label: 'مصروف عام' }];

    const listFor = function (pt) {
      if (pt === 'customer') return D.customers.map(function (c) { return { value: c.id, label: c.name }; });
      if (pt === 'supplier') return D.suppliers.map(function (s) { return { value: s.id, label: s.name }; });
      return [];
    };

    const parties = listFor(partyType);

    let html = '<div class="card">' +
      '<div class="row between" style="margin-bottom:10px">' +
        '<div class="small muted">' + (isReceipt ? 'قبض من عميل أو إيراد آخر' : 'دفعة لمورد أو مصروف') + '</div>' +
        UI.badge(isReceipt ? 'قبض' : 'صرف', isReceipt ? 'ok' : 'bad') +
      '</div>' +
      UI.field({ label: 'نوع الطرف', name: 'partyType', options: partyOptions, value: partyType }) +
      (parties.length ? UI.field({
        label: isReceipt ? 'العميل' : 'المورد', name: 'partyId',
        options: [{ value: '', label: 'اختر...' }].concat(parties), value: preselect, required: partyType !== 'general'
      }) : '<div class="form-note">' + (partyType === 'customer' ? 'مفيش عملاء مسجلين.' : 'مفيش موردين مسجلين.') + '</div>') +
      UI.fieldRow(
        { label: 'المبلغ', name: 'amount', type: 'number', inputmode: 'decimal', step: 'any', min: 0, required: true },
        { label: 'التاريخ', name: 'date', type: 'date', value: U.today(), required: true }
      ) +
      UI.field({ label: 'الحساب', name: 'accountId', options: accOpts, value: accOpts[0].value, required: true }) +
      UI.field({ label: 'طريقة الدفع', name: 'method', options: [{ value: 'cash', label: 'نقدي' }, { value: 'bank', label: 'تحويل / بنك' }] }) +
      UI.field({ label: 'البيان', name: 'note', placeholder: isReceipt ? 'مثال: دفعة من فاتورة INV-0003' : 'مثال: كهرباء المصنع' }) +
    '</div>';
    html += '<div class="sticky-save"><button class="btn primary block" id="savePay">تسجيل ' + (isReceipt ? 'القبض' : 'الصرف') + '</button></div>';

    el.innerHTML = html;

    const ptSelect = el.querySelector('[name=partyType]');
    ptSelect.addEventListener('change', function () {
      const q = isReceipt ? 'receipt' : 'payment';
      App.go('/payments/new?type=' + q + '&party=' + ptSelect.value);
    });

    el.querySelector('#savePay').addEventListener('click', async function () {
      const data = {};
      el.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      try {
        await Store.savePayment({
          type: type, partyType: data.partyType, partyId: data.partyId,
          amount: data.amount, date: data.date, accountId: data.accountId,
          method: data.method, note: data.note
        });
        const D2 = await Model.load(true);
        const bal = Model.accountBalance(D2, data.accountId);
        if (bal < 0) UI.toast('اتسجلت، بس رصيد الحساب بقى سالب (' + U.money(bal) + ') — راجع الرصيد الافتتاحي', 'bad');
        else UI.toast('تم تسجيل الحركة', 'ok');
        App.go('/payments');
      } catch (e) {
        UI.toast(e.message || 'حصل خطأ', 'bad');
      }
    });
  }
};

Views.accountDetail = {
  title: 'كشف حساب',
  async render(el, params) {
    const D = await Model.load(true);
    const acc = D.maps.account.get(params.id);
    if (!acc) { el.innerHTML = UI.empty('wallet', 'الحساب غير موجود'); return; }
    const bal = Model.accountBalance(D, acc.id);
    const ledger = Model.accountLedger(D, acc.id).slice().reverse();
    const inflow = D.payments.filter(function (p) { return p.accountId === acc.id && p.type === 'receipt'; })
      .reduce(function (s, p) { return s + U.num(p.amount); }, 0);
    const outflow = D.payments.filter(function (p) { return p.accountId === acc.id && p.type === 'payment'; })
      .reduce(function (s, p) { return s + U.num(p.amount); }, 0);

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(acc.name) + '</h2>' +
      '<div class="small muted">' + U.esc(acc.type === 'bank' ? 'بنك' : 'خزنة') + '</div></div>' +
      '<div style="text-align:left"><div class="tiny muted">الرصيد</div>' +
      '<div style="font-size:19px;font-weight:800">' + U.money(bal) + '</div></div></div>' +
      '<div class="divider"></div>' +
      '<div class="kv"><span class="k">رصيد افتتاحي</span><span class="v">' + U.money(acc.openingBalance) + '</span></div>' +
      '<div class="kv"><span class="k">إجمالي المقبوض</span><span class="v" style="color:#1B7F4D">' + U.money(inflow) + '</span></div>' +
      '<div class="kv"><span class="k">إجمالي المصروف</span><span class="v" style="color:#B3261E">' + U.money(outflow) + '</span></div>' +
    '</div>';

    html += '<div class="section" style="margin-top:12px"><div class="btn-row">' +
      '<button class="btn primary sm" data-go="/payments/new?type=receipt">قبض</button>' +
      '<button class="btn ghost sm" data-go="/payments/new?type=payment">صرف</button></div></div>';

    html += '<div class="section"><div class="section-head"><h2>الحركة</h2>' +
      '<button class="link" id="csvBtn">تصدير CSV</button></div>';
    if (!ledger.length) {
      html += '<div class="card tight small muted">مفيش حركات على الحساب.</div>';
    } else {
      html += '<div class="list">' + ledger.map(function (r) {
        const isIn = r.debit > 0;
        return '<div class="list-item" style="cursor:default"><div class="main">' +
          '<div class="title">' + U.esc(r.kind) + ' ' + U.esc(r.ref) + '</div>' +
          '<div class="meta">' + U.fmtDate(r.date) + ' · ' + U.esc(r.desc) + '</div></div>' +
          '<div class="end"><div class="amt ' + (isIn ? 'pos' : 'neg') + '"><span class="sgn">' + (isIn ? '+' : '−') + U.fmt(isIn ? r.debit : r.credit) + '</span></div>' +
          '<div class="tiny muted">الرصيد ' + U.fmt(r.balance) + '</div></div></div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    el.innerHTML = html;
    bindGo(el);
    el.querySelector('#csvBtn').addEventListener('click', function () {
      const rows = [['التاريخ', 'النوع', 'المرجع', 'البيان', 'وارد', 'صادر', 'الرصيد']];
      Model.accountLedger(D, acc.id).forEach(function (r) {
        rows.push([U.fmtDate(r.date), r.kind, r.ref, r.desc, r.debit || '', r.credit || '', U.fmt(r.balance)]);
      });
      U.downloadCsv('account-' + acc.name + '.csv', rows);
      UI.toast('تم تصدير الملف', 'ok');
    });
  }
};
