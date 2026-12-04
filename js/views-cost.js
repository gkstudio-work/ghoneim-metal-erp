'use strict';

/* =========================================================
   Views — المستهلكات والمصروفات والأصول وتقارير الإنتاج
   ========================================================= */

/* ------------------------------ المستهلكات ------------------------------ */
Views.consumables = {
  title: 'المستهلكات',
  async render(el) {
    if (!Perm.can('fin.view')) { el.innerHTML = noPerm('fin.view'); bindGo(el); return; }
    const D2 = await P2.load(true);
    const canEdit = Perm.can('fin.edit');

    let totalValue = 0;
    const rows = D2.consumables.map(function (c) {
      const q = ProdStore.consumableStock(D2, c.id);
      const cost = ProdStore.consumableCost(D2, c.id);
      totalValue += q * cost;
      return { c: c, q: q, cost: cost };
    });

    let html = UI.pageHeader('المستهلكات', 'حجارة تجليخ، ورق صنفرة، دهانات، تغليف…',
      canEdit ? '<button class="btn primary sm" id="addC">' + I.icon('plus') + ' جديد</button>' : '');

    html += '<div class="grid2">' +
      statCard('قيمة المخزون', U.money(totalValue), 'بمتوسط سعر الشراء') +
      statCard('أنواع', U.fmt(D2.consumables.length), 'مستهلك') +
    '</div>';

    if (!rows.length) {
      html += '<div class="section" style="margin-top:12px"><div class="card">' + UI.empty('box', 'مفيش مستهلكات معرّفة. أضف اللي بتستهلكه في الإنتاج.') + '</div></div>';
    } else {
      html += '<div class="section" style="margin-top:12px"><div class="list">' + rows.map(function (r) {
        return '<div class="list-item" style="cursor:default">' +
          '<div class="avatar">' + I.icon('box') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(r.c.name) + '</div>' +
          '<div class="meta">المتاح ' + U.fmt(r.q) + ' ' + U.esc(r.c.unit || '') + ' · متوسط ' + U.money(r.cost) + '</div></div>' +
          '<div class="end">' +
            (canEdit ? '<button class="btn soft sm" data-buy="' + r.c.id + '">شراء</button>' : '') +
          '</div></div>';
      }).join('') + '</div></div>';
    }

    /* سجل الحركات */
    const moves = D2.consumableMoves.slice().sort(function (a, b) {
      return (a.date + a.createdAt) < (b.date + b.createdAt) ? 1 : -1;
    }).slice(0, 30);
    if (moves.length) {
      html += '<div class="section"><div class="section-head"><h2>آخر الحركات</h2></div><div class="list">' +
        moves.map(function (m) {
          const c = D2.map.consumable.get(m.consumableId);
          const isIn = U.num(m.qty) > 0;
          return '<div class="list-item" style="cursor:default">' +
            '<div class="avatar" style="background:' + (isIn ? '#E6F4EC' : '#FCEAE8') + ';color:' + (isIn ? '#1B7F4D' : '#B3261E') + '">' +
              I.icon(isIn ? 'arrowIn' : 'arrowOut') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(c ? c.name : 'مستهلك') + '</div>' +
            '<div class="meta">' + U.fmtDate(m.date) + ' · ' + (isIn ? 'شراء' : 'استهلاك') + (m.note ? ' · ' + U.esc(m.note) : '') + '</div></div>' +
            '<div class="end"><div class="amt ' + (isIn ? 'pos' : 'neg') + '">' + (isIn ? '+' : '') + U.fmt(m.qty) + '</div></div></div>';
        }).join('') + '</div></div>';
    }

    el.innerHTML = html;
    bindGo(el);

    function addForm() {
      UI.formModal({
        title: 'مستهلك جديد', submit: 'إضافة',
        body: UI.field({ label: 'الاسم', name: 'name', required: true, placeholder: 'مثال: حجر تجليخ ١٠٠' }) +
          UI.field({ label: 'الوحدة', name: 'unit', value: 'قطعة', placeholder: 'قطعة / كيلو / لتر / رول' }) +
          UI.field({ label: 'ملاحظة', name: 'note' }),
        async onSubmit(data) {
          await ProdStore.saveConsumable(data);
          UI.toast('تمت الإضافة', 'ok');
          App.refresh();
        }
      });
    }
    const a = el.querySelector('#addC');
    if (a) a.addEventListener('click', addForm);

    el.querySelectorAll('[data-buy]').forEach(function (b) {
      b.addEventListener('click', function () {
        const c = D2.map.consumable.get(b.getAttribute('data-buy'));
        UI.formModal({
          title: 'شراء ' + c.name, submit: 'تسجيل الشراء',
          body: UI.fieldRow(
            { label: 'الكمية', name: 'qty', type: 'number', step: 'any', min: 0, required: true },
            { label: 'سعر الوحدة', name: 'unitCost', type: 'number', step: 'any', min: 0, required: true }
          ) +
            UI.field({ label: 'التاريخ', name: 'date', type: 'date', value: U.today() }) +
            UI.field({ label: 'ملاحظة', name: 'note' }),
          async onSubmit(data) {
            await ProdStore.buyConsumable({ consumableId: c.id, qty: data.qty, unitCost: data.unitCost, date: data.date, note: data.note });
            UI.toast('اتسجل الشراء', 'ok');
            App.refresh();
          }
        });
      });
    });
  }
};

/* ------------------------------ المصروفات التشغيلية ------------------------------ */
Views.expenses = {
  title: 'المصروفات',
  async render(el, params) {
    if (!Perm.can('fin.view')) { el.innerHTML = noPerm('fin.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const period = params.query.period || 'all';
    const canEdit = Perm.can('fin.edit');

    const rows = D2.expenses.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; })
      .filter(function (x) { return period === 'all' || String(x.date).slice(0, 7) === period; });

    const total = rows.reduce(function (s, x) { return s + U.num(x.amount); }, 0);
    const direct = rows.filter(function (x) { return x.poId; }).reduce(function (s, x) { return s + U.num(x.amount); }, 0);

    let html = UI.pageHeader('المصروفات التشغيلية', 'كهرباء، إيجار، صيانة، وأي مصروف عام',
      canEdit ? '<button class="btn primary sm" id="addE">' + I.icon('plus') + ' مصروف</button>' : '');

    html += '<div class="card">' + UI.field({
      label: 'الفترة', name: 'period',
      options: [{ value: 'all', label: 'كل الفترات' }].concat(U.monthOptions(12)),
      value: period
    }) + '</div>';

    html += '<div class="grid2" style="margin-top:10px">' +
      statCard('إجمالي المصروف', U.money(total), U.count(rows.length, 'بند', 'بنود')) +
      statCard('مرتبط بأوامر إنتاج', U.money(direct), 'داخل تكلفة الإنتاج') +
    '</div>';

    if (!rows.length) {
      html += '<div class="section" style="margin-top:12px"><div class="card">' + UI.empty('wallet', 'مفيش مصروفات في الفترة دي.') + '</div></div>';
    } else {
      html += '<div class="section" style="margin-top:12px"><div class="list">' + rows.slice(0, 80).map(function (x) {
        const acc = D.maps.account.get(x.accountId);
        const po = D2.map.po.get(x.poId);
        return '<div class="list-item" style="cursor:default">' +
          '<div class="avatar" style="background:#FCEAE8;color:#B3261E">' + I.icon('wallet') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(x.category) + '</div>' +
          '<div class="meta">' + U.fmtDate(x.date) + (acc ? ' · ' + U.esc(acc.name) : ' · بدون خزنة') +
          (po ? ' · ' + U.esc(po.number) : '') + (x.note ? ' · ' + U.esc(x.note) : '') + '</div></div>' +
          '<div class="end"><div class="amt neg">−' + U.money(x.amount) + '</div></div></div>';
      }).join('') + '</div></div>';
    }

    el.innerHTML = html;
    bindGo(el);
    el.querySelector('[name=period]').addEventListener('change', function (e) {
      App.go('/expenses?period=' + e.target.value);
    });
    const a = el.querySelector('#addE');
    if (a) a.addEventListener('click', function () { expenseForm(D, D2); });
  }
};

function expenseForm(D, D2) {
  const cats = ['كهرباء', 'إيجار', 'صيانة', 'نقل', 'أخرى'];
  const accOpts = [{ value: '', label: 'بدون دفع من الخزنة' }].concat(D.accounts.map(function (a) {
    return { value: a.id, label: a.name + ' — ' + U.money(Model.accountBalance(D, a.id)) };
  }));
  UI.formModal({
    title: 'مصروف جديد', submit: 'تسجيل',
    body: UI.field({ label: 'البند', name: 'category', options: cats.map(function (c) { return { value: c, label: c }; }) }) +
      UI.fieldRow(
        { label: 'المبلغ', name: 'amount', type: 'number', step: 'any', min: 0, required: true },
        { label: 'التاريخ', name: 'date', type: 'date', value: U.today() }
      ) +
      UI.field({ label: 'الدفع من', name: 'accountId', options: accOpts, hint: 'لو اخترت خزنة، هيتسجل صرف في الخزنة' }) +
      UI.field({ label: 'على أمر إنتاج (اختياري)', name: 'poId', options: [{ value: '', label: 'مصروف عام' }].concat(
        D2.productionOrders.filter(function (p) { return p.status !== 'cancelled'; }).map(function (p) {
          return { value: p.id, label: p.number };
        })) }) +
      UI.field({ label: 'ملاحظة', name: 'note' }),
    async onSubmit(data) {
      await ProdStore.saveExpense({
        category: data.category, amount: data.amount, date: data.date,
        accountId: data.accountId, poId: data.poId, note: data.note
      });
      UI.toast('اتسجل المصروف', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ الأصول ------------------------------ */
Views.assets = {
  title: 'الأصول',
  async render(el) {
    if (!Perm.can('fin.view')) { el.innerHTML = noPerm('fin.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const canEdit = Perm.can('fin.edit');
    const total = D2.assets.reduce(function (s, a) { return s + U.num(a.amount); }, 0);

    let html = UI.pageHeader('الأصول والمعدات', 'شراء المعدات بيتسجل أصل — مش مصروف إنتاج',
      canEdit ? '<button class="btn primary sm" id="addA">' + I.icon('plus') + ' أصل</button>' : '');

    html += '<div class="card note">شراء معدات أو ماكينات بيتسجل هنا كأصل بقيمته، ومش بيدخل في تكلفة الإنتاج. الإهلاك بيتحسب في المرحلة الثالثة.</div>';

    html += '<div class="grid2" style="margin-top:10px">' +
      statCard('قيمة الأصول', U.money(total), U.count(D2.assets.length, 'أصل', 'أصول')) +
      statCard('الإهلاك', '—', 'المرحلة الثالثة') +
    '</div>';

    if (!D2.assets.length) {
      html += '<div class="section" style="margin-top:12px"><div class="card">' + UI.empty('bank', 'مفيش أصول مسجلة.') + '</div></div>';
    } else {
      html += '<div class="section" style="margin-top:12px"><div class="list">' + D2.assets.map(function (a) {
        const sup = D.maps.supplier.get(a.supplierId);
        return '<div class="list-item" style="cursor:default">' +
          '<div class="avatar">' + I.icon('bank') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(a.name) + '</div>' +
          '<div class="meta">' + U.fmtDate(a.date) + ' · ' + U.esc(a.category) + (sup ? ' · ' + U.esc(sup.name) : '') +
          (a.depreciationYears ? ' · إهلاك ' + a.depreciationYears + ' سنة' : '') + '</div></div>' +
          '<div class="end"><div class="amt">' + U.money(a.amount) + '</div></div></div>';
      }).join('') + '</div></div>';
    }

    el.innerHTML = html;
    bindGo(el);
    const b = el.querySelector('#addA');
    if (b) b.addEventListener('click', function () {
      const accOpts = [{ value: '', label: 'بدون دفع من الخزنة' }].concat(D.accounts.map(function (x) {
        return { value: x.id, label: x.name + ' — ' + U.money(Model.accountBalance(D, x.id)) };
      }));
      UI.formModal({
        title: 'أصل جديد', submit: 'تسجيل الأصل',
        body: UI.field({ label: 'اسم الأصل', name: 'name', required: true, placeholder: 'مثال: ماكينة لحام' }) +
          UI.fieldRow(
            { label: 'القيمة', name: 'amount', type: 'number', step: 'any', min: 0, required: true },
            { label: 'التاريخ', name: 'date', type: 'date', value: U.today() }
          ) +
          UI.fieldRow(
            { label: 'التصنيف', name: 'category', options: ['معدات', 'ماكينات', 'أثاث', 'مركبات', 'أخرى'].map(function (c) { return { value: c, label: c }; }) },
            { label: 'سنوات الإهلاك (اختياري)', name: 'depreciationYears', type: 'number', min: 0 }
          ) +
          UI.field({ label: 'المورد', name: 'supplierId', options: [{ value: '', label: 'بدون' }].concat(D.suppliers.map(function (s) { return { value: s.id, label: s.name }; })) }) +
          UI.field({ label: 'الدفع من', name: 'accountId', options: accOpts }) +
          UI.field({ label: 'ملاحظة', name: 'note' }),
        async onSubmit(data) {
          await ProdStore.saveAsset(data);
          UI.toast('اتسجل الأصل', 'ok');
          App.refresh();
        }
      });
    });
  }
};

/* ------------------------------ تقارير الإنتاج ------------------------------ */
Views.prodReports = {
  title: 'تقارير الإنتاج',
  async render(el, params) {
    if (!Perm.can('report.view')) { el.innerHTML = noPerm('report.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const tab = params.query.tab || 'orders';
    const costOk = Perm.can('cost.view');
    const payOk = Perm.can('payroll.view');
    const period = params.query.period || 'all';

    const inPeriod = function (d) { return period === 'all' || String(d).slice(0, 7) === period; };
    const pos = D2.productionOrders.filter(function (po) {
      return period === 'all' || inPeriod(po.date) || D2.prodEntries.some(function (e) { return e.poId === po.id && inPeriod(e.date); });
    });

    let html = UI.pageHeader('تقارير الإنتاج', 'أرقام من الحركات الفعلية', '');
    html += '<div class="card">' + UI.field({
      label: 'الفترة', name: 'period',
      options: [{ value: 'all', label: 'كل الفترات' }].concat(U.monthOptions(12)), value: period
    }) + '</div>';

    const tabs = [['orders', 'الأوامر'], ['workers', 'العمال'], ['rejects', 'الهوالك'], ['consumables', 'المستهلكات'], ['cost', 'التكاليف']];
    html += '<div class="seg" style="margin-top:10px;flex-wrap:wrap">' + tabs.map(function (t) {
      return '<button class="' + (tab === t[0] ? 'active' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';

    /* ---------- الأوامر ---------- */
    if (tab === 'orders') {
      const rows = pos.map(function (po) {
        const s = P2.poSummary(D, D2, po);
        return { po: po, s: s };
      }).sort(function (a, b) { return (a.po.date < b.po.date) ? 1 : -1; });

      html += '<div class="section"><div class="section-head"><h2>تقدم الأوامر</h2><button class="link" data-csv="orders">CSV</button></div>' +
        '<div class="table-card"><div class="table-wrap"><table class="table">' +
        '<thead><tr><th>الأمر</th><th class="num">مخطط</th><th class="num">مقبول</th><th class="num">مرفوض</th><th class="num">تحت التشغيل</th><th class="num">%</th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (r) {
          return '<tr><td><b>' + U.esc(r.po.number) + '</b><div class="tiny muted">' + U.fmtDate(r.po.date) +
            (r.po.dueDate ? ' → ' + U.fmtDate(r.po.dueDate) : '') + '</div></td>' +
            '<td class="num">' + U.fmt(r.s.planned) + '</td><td class="num">' + U.fmt(r.s.accepted) + '</td>' +
            '<td class="num">' + U.fmt(r.s.rejected) + '</td><td class="num">' + U.fmt(r.s.open) + '</td>' +
            '<td class="num">' + r.s.pct + '%</td></tr>';
        }).join('') : '<tr><td colspan="6" class="muted center">مفيش أوامر</td></tr>') +
        '</tbody></table></div></div></div>';

      const late = P2.delayed(D2);
      html += '<div class="section"><div class="section-head"><h2>التأخير والكميات غير المكتملة</h2></div>';
      if (!late.length) {
        html += '<div class="card tight small muted center">مفيش أوامر متأخرة.</div>';
      } else {
        html += '<div class="list">' + late.map(function (po) {
          const s = P2.poSummary(D, D2, po);
          return '<button class="list-item" data-go="/production/' + po.id + '">' +
            '<div class="avatar" style="background:#FCEAE8;color:#B3261E">' + I.icon('alert') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(po.number) + '</div>' +
            '<div class="meta">متأخر عن ' + U.fmtDate(po.dueDate) + ' · ناقص ' + U.fmt(s.open) + '</div></div></button>';
        }).join('') + '</div>';
      }
      html += '</div>';
    }

    /* ---------- العمال ---------- */
    if (tab === 'workers') {
      const accMap = P2.acceptedByAssignment(D2);
      const rows = D2.workers.map(function (w) {
        let accepted = 0, rejected = 0, earned = 0;
        D2.assignments.filter(function (a) { return a.workerId === w.id; }).forEach(function (a) {
          accepted += accMap.get(a.id) || 0;
          rejected += P2.rejectedByAssignment(D2).get(a.id) || 0;
          earned += P2.assignmentStats(D2, a).base;
        });
        const acc = P2.workerAccount(D, D2, w.id);
        return { w: w, accepted: accepted, rejected: rejected, earned: earned, acc: acc };
      }).sort(function (a, b) { return b.accepted - a.accepted; });

      html += '<div class="section"><div class="section-head"><h2>إنتاجية العمال</h2><button class="link" data-csv="workers">CSV</button></div>' +
        '<div class="table-card"><div class="table-wrap"><table class="table">' +
        '<thead><tr><th>العامل</th><th class="num">مقبول</th><th class="num">مرفوض</th><th class="num">مقطوعية</th>' +
        (payOk ? '<th class="num">مستحق</th>' : '') + '</tr></thead><tbody>' +
        (rows.length ? rows.map(function (r) {
          return '<tr><td><b>' + U.esc(r.w.name) + '</b><div class="tiny muted">' + ProdStore.kindLabel(r.w.kind) + '</div></td>' +
            '<td class="num">' + U.fmt(r.accepted) + '</td><td class="num">' + U.fmt(r.rejected) + '</td>' +
            '<td class="num">' + U.fmt(r.earned) + '</td>' +
            (payOk ? '<td class="num" style="color:' + (r.acc.due > 0 ? '#B3261E' : '#1B7F4D') + '">' + U.fmt(r.acc.due) + '</td>' : '') +
            '</tr>';
        }).join('') : '<tr><td colspan="5" class="muted center">مفيش عمال</td></tr>') +
        '</tbody></table></div></div></div>';

      if (payOk) {
        const totalDue = D2.workers.reduce(function (s, w) { return s + Math.max(0, P2.workerAccount(D, D2, w.id).due); }, 0);
        const totalPaid = D.payments.filter(function (p) { return p.partyType === 'worker'; })
          .reduce(function (s, p) { return s + U.num(p.amount); }, 0);
        html += '<div class="grid2">' +
          statCard('مستحقات غير مدفوعة', U.money(totalDue), 'كل العمال') +
          statCard('إجمالي المدفوع', U.money(totalPaid), 'سلف ورواتب ومدفوعات') +
        '</div>';
      }
    }

    /* ---------- الهوالك ---------- */
    if (tab === 'rejects') {
      const entries = D2.prodEntries.filter(function (e) { return U.num(e.qtyRejected) > 0 && inPeriod(e.date); });
      let wasteValue = 0;
      const byStage = new Map();
      entries.forEach(function (e) {
        const po = D2.map.po.get(e.poId);
        const line = po ? (po.lines || []).find(function (l) { return l.id === e.lineId; }) : null;
        let unit = 0;
        if (po && line) {
          const c = P2.lineCost(D, D2, po, line);
          const handled = c.accepted + c.rejected;
          unit = handled > 0 ? c.total / handled : 0;
        }
        wasteValue += U.num(e.qtyRejected) * unit;
        const key = P2.stageName(D2, e.stageId);
        byStage.set(key, (byStage.get(key) || 0) + U.num(e.qtyRejected));
      });
      const totalRej = entries.reduce(function (s, e) { return s + U.num(e.qtyRejected); }, 0);

      html += '<div class="grid2">' +
        statCard('إجمالي المرفوض', U.fmt(totalRej), 'قطعة') +
        statCard('قيمة الهوالك', costOk ? U.money(wasteValue) : '—', 'بتكلفة الإنتاج') +
      '</div>';

      html += '<div class="section" style="margin-top:12px"><div class="section-head"><h2>المرفوض حسب المرحلة</h2></div>' +
        '<div class="table-card"><div class="table-wrap"><table class="table"><thead><tr><th>المرحلة</th><th class="num">كمية</th></tr></thead><tbody>' +
        (byStage.size ? Array.from(byStage.entries()).map(function (r) {
          return '<tr><td>' + U.esc(r[0]) + '</td><td class="num">' + U.fmt(r[1]) + '</td></tr>';
        }).join('') : '<tr><td colspan="2" class="muted center">مفيش مرفوض</td></tr>') +
        '</tbody></table></div></div></div>';

      html += '<div class="section"><div class="section-head"><h2>سجل المرفوض</h2></div>' +
        (entries.length ? '<div class="list">' + entries.slice(0, 30).map(function (e) {
          const po = D2.map.po.get(e.poId);
          const w = D2.map.worker.get(e.workerId);
          return '<div class="list-item" style="cursor:default"><div class="avatar" style="background:#FCEAE8;color:#B3261E">' + I.icon('alert') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(po ? po.number : '') + ' · ' + U.esc(P2.stageName(D2, e.stageId)) + '</div>' +
            '<div class="meta">' + U.fmtDate(e.date) + (w ? ' · ' + U.esc(w.name) : '') + (e.note ? ' · ' + U.esc(e.note) : '') + '</div></div>' +
            '<div class="end"><div class="amt neg">' + U.fmt(e.qtyRejected) + '</div></div></div>';
        }).join('') + '</div>' : '<div class="card tight small muted center">مفيش مرفوض في الفترة.</div>') +
        '</div>';
    }

    /* ---------- المستهلكات ---------- */
    if (tab === 'consumables') {
      const rows = D2.consumables.map(function (c) {
        const used = D2.consumption.filter(function (x) { return x.consumableId === c.id && inPeriod(x.date); });
        const qty = used.reduce(function (s, x) { return s + U.num(x.qty); }, 0);
        const val = used.reduce(function (s, x) { return s + U.num(x.qty) * U.num(x.unitCost); }, 0);
        return { c: c, qty: qty, val: val, n: used.length };
      }).sort(function (a, b) { return b.val - a.val; });

      html += '<div class="section"><div class="section-head"><h2>استهلاك المستهلكات</h2><button class="link" data-csv="consumables">CSV</button></div>' +
        '<div class="table-card"><div class="table-wrap"><table class="table">' +
        '<thead><tr><th>المستهلك</th><th class="num">كمية</th><th class="num">قيمة</th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (r) {
          return '<tr><td>' + U.esc(r.c.name) + '</td><td class="num">' + U.fmt(r.qty) + ' ' + U.esc(r.c.unit || '') +
            '</td><td class="num">' + U.fmt(r.val) + '</td></tr>';
        }).join('') : '<tr><td colspan="3" class="muted center">مفيش مستهلكات</td></tr>') +
        '</tbody></table></div></div></div>';
    }

    /* ---------- التكاليف ---------- */
    if (tab === 'cost') {
      if (!costOk) {
        html += '<div class="card">' + UI.empty('alert', 'تقارير التكاليف والأرباح محمية — مش من ضمن صلاحياتك.') + '</div>';
      } else {
        const sums = pos.map(function (po) { return { po: po, s: P2.poSummary(D, D2, po) }; })
          .filter(function (x) { return x.s.accepted > 0 || x.s.total > 0; });

        html += '<div class="section"><div class="section-head"><h2>التقديري مقابل الفعلي</h2><button class="link" data-csv="cost">CSV</button></div>' +
          '<div class="table-card"><div class="table-wrap"><table class="table">' +
          '<thead><tr><th>الأمر</th><th class="num">تقديري</th><th class="num">فعلي</th><th class="num">فرق</th></tr></thead><tbody>' +
          (sums.length ? sums.map(function (x) {
            const diff = x.s.variance;
            return '<tr><td><b>' + U.esc(x.po.number) + '</b></td><td class="num">' + U.fmt(x.s.est) + '</td>' +
              '<td class="num">' + U.fmt(x.s.total) + '</td>' +
              '<td class="num" style="color:' + (diff > 0 ? '#B3261E' : '#1B7F4D') + '">' + signed(diff) + '</td></tr>';
          }).join('') : '<tr><td colspan="4" class="muted center">مفيش بيانات</td></tr>') +
          '</tbody></table></div></div></div>';

        /* تكلفة المنتج */
        const byProduct = new Map();
        sums.forEach(function (x) {
          x.s.lines.forEach(function (l) {
            const key = l.line.productId;
            const cur = byProduct.get(key) || { qty: 0, cost: 0 };
            cur.qty += l.sum.accepted;
            cur.cost += l.cost.total;
            byProduct.set(key, cur);
          });
        });
        const prodRows = Array.from(byProduct.entries()).map(function (e) {
          const p = D.maps.product.get(e[0]);
          return { name: p ? p.name : 'صنف', qty: e[1].qty, cost: e[1].cost, unit: e[1].qty > 0 ? e[1].cost / e[1].qty : 0 };
        }).sort(function (a, b) { return b.cost - a.cost; });

        html += '<div class="section"><div class="section-head"><h2>تكلفة المنتج</h2></div>' +
          '<div class="table-card"><div class="table-wrap"><table class="table">' +
          '<thead><tr><th>المنتج</th><th class="num">مقبول</th><th class="num">تكلفة</th><th class="num">للوحدة</th></tr></thead><tbody>' +
          (prodRows.length ? prodRows.map(function (r) {
            return '<tr><td>' + U.esc(r.name) + '</td><td class="num">' + U.fmt(r.qty) + '</td>' +
              '<td class="num">' + U.fmt(r.cost) + '</td><td class="num"><b>' + U.fmt(r.unit) + '</b></td></tr>';
          }).join('') : '<tr><td colspan="4" class="muted center">مفيش بيانات</td></tr>') +
          '</tbody></table></div></div></div>';

        /* تكلفة أمر العميل + الهامش */
        const byOrder = new Map();
        sums.forEach(function (x) {
          if (!x.po.orderId) return;
          const cur = byOrder.get(x.po.orderId) || { cost: 0, qty: 0 };
          cur.cost += x.s.total;
          cur.qty += x.s.accepted;
          byOrder.set(x.po.orderId, cur);
        });
        const ordRows = Array.from(byOrder.entries()).map(function (e) {
          const o = D.orders.find(function (x) { return x.id === e[0]; });
          const value = o ? Model.linesTotal(o.lines, o.discount) : 0;
          const cust = o ? D.maps.customer.get(o.customerId) : null;
          return { number: o ? o.number : '—', cust: cust ? cust.name : '', cost: e[1].cost, qty: e[1].qty, value: value, margin: value - e[1].cost };
        }).sort(function (a, b) { return b.cost - a.cost; });

        html += '<div class="section"><div class="section-head"><h2>تكلفة وربحية أوامر العملاء</h2></div>' +
          '<div class="table-card"><div class="table-wrap"><table class="table">' +
          '<thead><tr><th>الأمر</th><th class="num">قيمة البيع</th><th class="num">التكلفة</th><th class="num">هامش</th></tr></thead><tbody>' +
          (ordRows.length ? ordRows.map(function (r) {
            return '<tr><td><b>' + U.esc(r.number) + '</b><div class="tiny muted">' + U.esc(r.cust) + '</div></td>' +
              '<td class="num">' + U.fmt(r.value) + '</td><td class="num">' + U.fmt(r.cost) + '</td>' +
              '<td class="num" style="color:' + (r.margin < 0 ? '#B3261E' : '#1B7F4D') + '"><b>' + U.fmt(r.margin) + '</b></td></tr>';
          }).join('') : '<tr><td colspan="4" class="muted center">مفيش أوامر مرتبطة</td></tr>') +
          '</tbody></table></div></div></div>';

        const tot = sums.reduce(function (a, x) {
          a.est += x.s.est; a.total += x.s.total; a.material += x.s.material;
          a.labour += x.s.labour; a.consumables += x.s.consumables; a.overhead += x.s.overhead;
          return a;
        }, { est: 0, total: 0, material: 0, labour: 0, consumables: 0, overhead: 0 });

        html += '<div class="section"><div class="card tight">' +
          '<div class="kv"><span class="k">مواد خام</span><span class="v">' + U.money(tot.material) + '</span></div>' +
          '<div class="kv"><span class="k">عمالة</span><span class="v">' + U.money(tot.labour) + '</span></div>' +
          '<div class="kv"><span class="k">مستهلكات</span><span class="v">' + U.money(tot.consumables) + '</span></div>' +
          '<div class="kv"><span class="k">مصاريف غير مباشرة</span><span class="v">' + U.money(tot.overhead) + '</span></div>' +
          '<div class="kv"><span class="k"><b>إجمالي الفعلي</b></span><span class="v">' + U.money(tot.total) + '</span></div>' +
          '<div class="kv"><span class="k">إجمالي التقديري</span><span class="v">' + U.money(tot.est) + '</span></div>' +
        '</div></div>';
      }
    }

    el.innerHTML = html;
    bindGo(el);
    el.querySelector('[name=period]').addEventListener('change', function (e) {
      App.go('/prod-reports?tab=' + tab + '&period=' + e.target.value);
    });
    el.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('/prod-reports?tab=' + b.getAttribute('data-tab') + '&period=' + period); });
    });

    el.querySelectorAll('[data-csv]').forEach(function (b) {
      b.addEventListener('click', function () {
        const kind = b.getAttribute('data-csv');
        let rows = [];
        if (kind === 'orders') {
          rows = [['الأمر', 'التاريخ', 'مخطط', 'مقبول', 'مرفوض', 'متبقي', 'نسبة']].concat(pos.map(function (po) {
            const s = P2.poSummary(D, D2, po);
            return [po.number, po.date, s.planned, s.accepted, s.rejected, s.open, s.pct + '%'];
          }));
        } else if (kind === 'workers') {
          rows = [['العامل', 'النوع', 'مقبول', 'مرفوض', 'مقطوعية', 'مستحق']].concat(D2.workers.map(function (w) {
            const accMap = P2.acceptedByAssignment(D2);
            let accepted = 0, earned = 0;
            D2.assignments.filter(function (a) { return a.workerId === w.id; }).forEach(function (a) {
              accepted += accMap.get(a.id) || 0;
              earned += P2.assignmentStats(D2, a).base;
            });
            return [w.name, ProdStore.kindLabel(w.kind), accepted, 0, earned, P2.workerAccount(D, D2, w.id).due];
          }));
        } else if (kind === 'consumables') {
          rows = [['المستهلك', 'الكمية', 'القيمة']].concat(D2.consumables.map(function (c) {
            const used = D2.consumption.filter(function (x) { return x.consumableId === c.id && inPeriod(x.date); });
            return [c.name, used.reduce(function (s, x) { return s + U.num(x.qty); }, 0),
              used.reduce(function (s, x) { return s + U.num(x.qty) * U.num(x.unitCost); }, 0)];
          }));
        } else if (kind === 'cost') {
          rows = [['الأمر', 'تقديري', 'فعلي', 'فرق', 'تكلفة الوحدة']].concat(pos.map(function (po) {
            const s = P2.poSummary(D, D2, po);
            return [po.number, s.est, s.total, s.variance, s.unit];
          }));
        }
        U.downloadCsv('production-' + kind + '.csv', rows);
        UI.toast('تم التصدير', 'ok');
      });
    });
  }
};
