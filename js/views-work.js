'use strict';

/* =========================================================
   Views — العمالة والرواتب ومراحل الإنتاج
   ========================================================= */

/* ------------------------------ مراحل الإنتاج ------------------------------ */
Views.stages = {
  title: 'مراحل الإنتاج',
  async render(el) {
    if (!Perm.can('prod.view')) { el.innerHTML = noPerm('prod.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const edit = Perm.can('prod.edit');

    let html = UI.pageHeader('مراحل الإنتاج', 'عرّف مراحلك بنفسك — مفيش مراحل ثابتة',
      edit ? '<button class="btn primary sm" id="addStage">' + I.icon('plus') + ' مرحلة</button>' : '');

    if (!D2.stages.length) {
      html += '<div class="card">' + UI.empty('layers', 'مفيش مراحل بعد. أضف مراحلك (تشطيب، دهان، تغليف، تجميع، أو أي مرحلة عندك).',
        edit ? '<button class="btn primary sm" id="addStage2">إضافة مرحلة</button>' : '') + '</div>';
    } else {
      html += '<div class="list">' + D2.stages.map(function (s) {
        const used = D2.productionOrders.reduce(function (n, po) {
          return n + (po.lines || []).filter(function (l) { return (l.route || []).indexOf(s.id) >= 0; }).length;
        }, 0);
        return '<button class="list-item" data-edit-stage="' + s.id + '">' +
          '<div class="avatar">' + I.icon('layers') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(s.name) + '</div>' +
          '<div class="meta">' + U.esc(stageKindLabel(s.kind)) + ' · مستخدمة في ' + U.count(used, 'صنف', 'أصناف') +
          (s.active === false ? ' · موقوفة' : '') + '</div></div></button>';
      }).join('') + '</div>';
    }

    /* خطوط إنتاج المنتجات */
    html += '<div class="section" style="margin-top:16px"><div class="section-head"><h2>خط إنتاج كل منتج</h2></div>' +
      '<div class="card tight small muted">خط الإنتاج الافتراضي لكل منتج — بيتنسخ تلقائيًا لأمر الإنتاج الجديد، وتقدر تغيّره في الأمر نفسه.</div>';
    if (!D.products.length) {
      html += '<div class="card tight small muted center" style="margin-top:8px">مفيش منتجات.</div>';
    } else {
      html += '<div class="list" style="margin-top:8px">' + D.products.map(function (p) {
        const route = P2.routeFor(D2, p.id);
        return '<button class="list-item" data-route="' + p.id + '">' +
          '<div class="avatar">' + I.icon('box') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(p.name) + '</div>' +
          '<div class="meta">' + (route.length ? route.map(function (id) { return U.esc(P2.stageName(D2, id)); }).join(' ← ') : 'مفيش خط — اختار مراحل') + '</div></div>' +
          '<div class="end">' + UI.badge(route.length + ' مرحلة', route.length ? 'blue' : 'gray') + '</div></button>';
      }).join('') + '</div>';
    }
    html += '</div>';

    el.innerHTML = html;
    bindGo(el);

    function stageForm(stage) {
      const kinds = [{ value: 'finishing', label: 'تشطيب' }, { value: 'painting', label: 'دهان' },
        { value: 'packaging', label: 'تغليف' }, { value: 'assembly', label: 'تجميع' }, { value: 'other', label: 'أخرى' }];
      UI.formModal({
        title: stage ? 'تعديل مرحلة' : 'مرحلة جديدة', submit: 'حفظ',
        body: UI.field({ label: 'اسم المرحلة', name: 'name', required: true, value: stage ? stage.name : '', placeholder: 'مثال: جلفنة' }) +
          UI.fieldRow(
            { label: 'النوع', name: 'kind', options: kinds, value: stage ? stage.kind : 'other' },
            { label: 'الترتيب', name: 'seq', type: 'number', min: 0, value: stage ? U.num(stage.seq) : 0 }
          ) +
          UI.field({ label: 'ملاحظة', name: 'note', value: stage ? stage.note : '' }) +
          '<div class="tag-legend">' + ['تشطيب', 'دهان', 'تغليف', 'تجميع'].map(function (s) {
            return '<button type="button" class="chip" data-suggest="' + s + '">' + s + '</button>';
          }).join('') + '</div>',
        onMount(f) {
          f.querySelectorAll('[data-suggest]').forEach(function (b) {
            b.addEventListener('click', function () { f.querySelector('[name=name]').value = b.getAttribute('data-suggest'); });
          });
        },
        async onSubmit(data) {
          await ProdStore.saveStage(data, stage ? stage.id : null);
          UI.toast('تم الحفظ', 'ok');
          App.refresh();
        }
      });
    }

    const a1 = el.querySelector('#addStage'); if (a1) a1.addEventListener('click', function () { stageForm(null); });
    const a2 = el.querySelector('#addStage2'); if (a2) a2.addEventListener('click', function () { stageForm(null); });
    el.querySelectorAll('[data-edit-stage]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!edit) return;
        const s = D2.map.stage.get(b.getAttribute('data-edit-stage'));
        stageForm(s);
      });
    });
    el.querySelectorAll('[data-route]').forEach(function (b) {
      b.addEventListener('click', function () { routeModal(b.getAttribute('data-route'), D2, edit); });
    });
  }
};

function stageKindLabel(k) {
  return { finishing: 'تشطيب', painting: 'دهان', packaging: 'تغليف', assembly: 'تجميع' }[k] || 'أخرى';
}

function routeModal(productId, D2, edit) {
  const p = D2.stages;
  const cur = P2.routeFor(D2, productId);
  const body = '<div class="form-note">اختار المراحل بالترتيب اللي بتتنفذ بيه.</div>' +
    '<div class="chips" id="routeChips">' + (cur.length ? cur.map(function (id) {
      return '<span class="chip" data-cid="' + id + '">' + U.esc(P2.stageName(D2, id)) + '<button type="button" data-rm="' + id + '">×</button></span>';
    }).join('') : '<span class="tiny muted">مفيش مراحل</span>') + '</div>' +
    '<div class="row" style="margin:8px 0"><select id="routePick" style="flex:1">' +
      '<option value="">أضف مرحلة…</option>' + p.map(function (s) { return '<option value="' + s.id + '">' + U.esc(s.name) + '</option>'; }).join('') +
    '</select></div>';
  let list = cur.slice();
  UI.formModal({
    title: 'خط إنتاج المنتج', submit: 'حفظ', body: body,
    onMount(f) {
      const box = f.querySelector('#routeChips');
      function paint() {
        box.innerHTML = list.length ? list.map(function (id) {
          return '<span class="chip">' + U.esc(P2.stageName(D2, id)) + '<button type="button" data-rm="' + id + '">×</button></span>';
        }).join('') : '<span class="tiny muted">مفيش مراحل</span>';
        box.querySelectorAll('[data-rm]').forEach(function (b) {
          b.addEventListener('click', function () {
            list = list.filter(function (x) { return x !== b.getAttribute('data-rm'); });
            paint();
          });
        });
      }
      f.querySelector('#routePick').addEventListener('change', function (e) {
        if (!e.target.value) return;
        list.push(e.target.value);
        e.target.value = '';
        paint();
      });
      paint();
    },
    async onSubmit() {
      await ProdStore.saveRoute(productId, list);
      UI.toast('تم حفظ خط الإنتاج', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ العمال ------------------------------ */
Views.workers = {
  title: 'العمال',
  async render(el, params) {
    if (!Perm.can('work.view')) { el.innerHTML = noPerm('work.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const tab = params.query.tab || 'all';
    const showMoney = Perm.can('payroll.view');

    let totalDue = 0;
    const rows = D2.workers.map(function (w) {
      const acc = P2.workerAccount(D, D2, w.id);
      totalDue += Math.max(0, acc.due);
      return { w: w, acc: acc };
    });

    let html = UI.pageHeader('العمال', U.count(D2.workers.length, 'عامل', 'عمال'),
      Perm.can('work.edit') ? '<button class="btn primary sm" data-go="/workers/new">' + I.icon('plus') + ' عامل</button>' : '');

    if (showMoney) {
      html += '<div class="grid2">' +
        statCard('إجمالي المستحق', U.money(totalDue), 'غير مدفوع للعمال') +
        statCard('عمال نشطين', U.fmt(D2.workers.filter(function (w) { return w.active !== false; }).length), 'من ' + U.fmt(D2.workers.length)) +
      '</div>';
    }

    html += '<div class="seg" style="margin-top:12px">' +
      '<button class="' + (tab === 'all' ? 'active' : '') + '" data-tab="all">الكل</button>' +
      '<button class="' + (tab === 'piece' ? 'active' : '') + '" data-tab="piece">مقطوعية</button>' +
      '<button class="' + (tab === 'daily' ? 'active' : '') + '" data-tab="daily">يومي</button>' +
      '<button class="' + (tab === 'monthly' ? 'active' : '') + '" data-tab="monthly">شهري</button>' +
    '</div>';

    let list = rows;
    if (tab !== 'all') list = rows.filter(function (r) { return r.w.kind === tab; });

    if (!list.length) {
      html += '<div class="card">' + UI.empty('users', 'مفيش عمال هنا. سجّل أول عامل.',
        Perm.can('work.edit') ? '<button class="btn primary sm" data-go="/workers/new">إضافة عامل</button>' : '') + '</div>';
    } else {
      html += '<div class="list">' + list.map(function (r) {
        return '<button class="list-item" data-go="/workers/' + r.w.id + '">' +
          '<div class="avatar">' + U.esc(U.initials(r.w.name)) + '</div>' +
          '<div class="main"><div class="title">' + U.esc(r.w.name) + '</div>' +
          '<div class="meta">' + ProdStore.kindLabel(r.w.kind) +
          (r.w.kind === 'monthly' ? ' · ' + U.money(r.w.monthlySalary) : '') +
          (r.w.kind === 'daily' ? ' · ' + U.money(r.w.dailyRate) + '/يوم' : '') +
          (r.w.active === false ? ' · موقوف' : '') + '</div></div>' +
          '<div class="end">' + (showMoney
            ? '<div class="amt ' + (r.acc.due > 0 ? 'neg' : '') + '">' + U.money(r.acc.due) + '</div>' +
              '<div class="tiny muted">مستحق</div>'
            : '') + '</div></button>';
      }).join('') + '</div>';
    }

    html += '<div class="section" style="margin-top:16px"><div class="grid2">' +
      '<button class="btn ghost sm" data-go="/payroll">' + I.icon('wallet') + ' الرواتب والسلف</button>' +
      '<button class="btn ghost sm" data-go="/prod-reports?tab=workers">' + I.icon('chart') + ' إنتاجية العمال</button>' +
    '</div></div>';

    el.innerHTML = html;
    bindGo(el);
    el.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('/workers?tab=' + b.getAttribute('data-tab')); });
    });
  }
};

Views.workerNew = {
  title: 'عامل',
  async render(el, params) {
    if (!Perm.can('work.edit')) { el.innerHTML = noPerm('work.edit'); bindGo(el); return; }
    const D2 = await P2.load(true);
    const w = params.id ? D2.map.worker.get(params.id) : null;

    let html = '<div class="card">' +
      UI.field({ label: 'الاسم', name: 'name', required: true, value: w ? w.name : '' }) +
      UI.field({ label: 'التليفون', name: 'phone', type: 'tel', value: w ? w.phone : '' }) +
      UI.field({ label: 'نوع الأجر', name: 'kind', options: [
        { value: 'piece', label: 'بالمقطوعية (بالوحدة)' },
        { value: 'daily', label: 'يومي' },
        { value: 'monthly', label: 'شهري' }
      ], value: w ? w.kind : 'piece' }) +
      '<div id="payBox"></div>' +
      UI.field({ label: 'ملاحظة', name: 'note', type: 'textarea', value: w ? w.note : '' }) +
    '</div>';
    html += '<div class="sticky-save"><button class="btn primary block" id="saveW">حفظ</button></div>';
    el.innerHTML = html;

    function payBox() {
      const kind = el.querySelector('[name=kind]').value;
      const box = el.querySelector('#payBox');
      if (kind === 'monthly') {
        box.innerHTML = UI.field({ label: 'الراتب الشهري', name: 'monthlySalary', type: 'number', step: 'any', min: 0, value: w ? w.monthlySalary : '' });
      } else if (kind === 'daily') {
        box.innerHTML = UI.field({ label: 'أجر اليوم', name: 'dailyRate', type: 'number', step: 'any', min: 0, value: w ? w.dailyRate : '' });
      } else {
        box.innerHTML = '<div class="form-note">أجر المقطوعية بيتحدد في كل تعيين على حدة — مش ثابت.</div>';
      }
    }
    el.querySelector('[name=kind]').addEventListener('change', payBox);
    payBox();

    el.querySelector('#saveW').addEventListener('click', async function () {
      const data = {};
      el.querySelectorAll('[name]').forEach(function (i) { data[i.name] = i.value; });
      try {
        const rec = await ProdStore.saveWorker(data, w ? w.id : null);
        UI.toast('تم الحفظ', 'ok');
        App.go('/workers/' + rec.id);
      } catch (e) { UI.toast(e.message, 'bad'); }
    });
  }
};

Views.workerDetail = {
  title: 'حساب العامل',
  async render(el, params) {
    if (!Perm.can('work.view')) { el.innerHTML = noPerm('work.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const w = D2.map.worker.get(params.id);
    if (!w) { el.innerHTML = UI.empty('users', 'العامل غير موجود'); return; }
    const acc = P2.workerAccount(D, D2, w.id);
    const showMoney = Perm.can('payroll.view');
    const assigns = D2.assignments.filter(function (a) { return a.workerId === w.id; });
    const logs = D2.labourLogs.filter(function (l) { return l.workerId === w.id; });
    const pays = D.payments.filter(function (p) { return p.partyType === 'worker' && p.partyId === w.id; });

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(w.name) + '</h2>' +
      '<div class="small muted">' + ProdStore.kindLabel(w.kind) + (w.phone ? ' · ' + U.esc(w.phone) : '') + '</div></div>' +
      UI.badge(w.active === false ? 'موقوف' : 'نشط', w.active === false ? 'gray' : 'ok') + '</div>';

    if (showMoney) {
      html += '<div class="divider"></div>' +
        '<div class="kv"><span class="k">أجر مقطوعية</span><span class="v">' + U.money(acc.piece) + '</span></div>' +
        '<div class="kv"><span class="k">أيام / ساعات</span><span class="v">' + U.money(acc.time) + '</span></div>' +
        (acc.payroll ? '<div class="kv"><span class="k">رواتب مستحقة</span><span class="v">' + U.money(acc.payroll) + '</span></div>' : '') +
        '<div class="kv"><span class="k">إضافات معتمدة</span><span class="v">' + U.money(acc.bonus) + '</span></div>' +
        '<div class="kv"><span class="k">خصومات معتمدة</span><span class="v" style="color:#B3261E">' + U.money(acc.deduction) + '</span></div>' +
        '<div class="kv"><span class="k">إجمالي المستحق</span><span class="v">' + U.money(acc.earned - acc.deduction) + '</span></div>' +
        '<div class="kv"><span class="k">المدفوع</span><span class="v">' + U.money(acc.paid) + '</span></div>' +
        '<div class="kv"><span class="k"><b>الباقي</b></span><span class="v" style="color:' + (acc.due >= 0 ? '#1B7F4D' : '#B3261E') + '">' +
          U.money(acc.due) + '</span></div>';
    } else {
      html += '<div class="form-note" style="margin-top:10px">بيانات الأجر محمية — مش من ضمن صلاحياتك.</div>';
    }
    html += '</div>';

    /* أزرار */
    if (showMoney && Perm.can('payroll.pay')) {
      html += '<div class="section" style="margin-top:12px"><div class="btn-row">' +
        '<button class="btn primary sm" id="payBtn">صرف مستحقات</button>' +
        '<button class="btn ghost sm" id="advBtn">سلفة</button>' +
      '</div></div>';
    }
    html += '<div class="section" style="margin-top:10px"><div class="btn-row">' +
      (Perm.can('work.edit') ? '<button class="btn ghost sm" id="logBtn">يومية</button>' : '') +
      (Perm.can('payroll.approve') ? '<button class="btn ghost sm" id="adjBtn">إضافة / خصم</button>' : '') +
      (Perm.can('work.edit') ? '<button class="btn ghost sm" id="editW">تعديل</button>' : '') +
    '</div></div>';

    /* كشف الحساب */
    const rows = [];
    assigns.forEach(function (a) {
      const st = P2.assignmentStats(D2, a);
      if (st.base || st.accepted) {
        rows.push({ date: a.date, kind: 'مقطوعية', desc: P2.stageName(D2, a.stageId) + ' · ' + U.fmt(st.accepted) + ' × ' + U.fmt(st.rate), amount: st.base });
      }
    });
    logs.forEach(function (l) {
      rows.push({ date: l.date, kind: 'أيام', desc: U.fmt(l.days) + ' × ' + U.fmt(l.rate) + (l.note ? ' · ' + l.note : ''), amount: U.num(l.days) * U.num(l.rate) });
    });
    D2.payroll.filter(function (p) { return p.workerId === w.id; }).forEach(function (p) {
      rows.push({ date: p.period + '-01', kind: 'راتب', desc: 'راتب ' + U.monthLabel(p.period), amount: U.num(p.net) });
    });
    D2.adjustments.filter(function (a) { return a.workerId === w.id; }).forEach(function (a) {
      rows.push({ date: a.date, kind: a.kind === 'bonus' ? 'إضافة' : 'خصم', desc: a.reason, amount: a.kind === 'bonus' ? U.num(a.amount) : -U.num(a.amount) });
    });
    pays.forEach(function (p) {
      rows.push({ date: p.date, kind: p.wkind === 'advance' ? 'سلفة' : 'دفعة', desc: p.number + (p.note ? ' · ' + p.note : ''), amount: -U.num(p.amount) });
    });
    rows.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    let run = 0;
    rows.forEach(function (r) { run += r.amount; r.balance = run; });

    html += '<div class="section"><div class="section-head"><h2>كشف الحساب</h2>' +
      '<button class="link" id="csvW">CSV</button></div>';
    if (!rows.length) {
      html += '<div class="card tight small muted center">مفيش حركات على حساب العامل.</div>';
    } else {
      html += '<div class="table-card"><div class="table-wrap"><table class="table">' +
        '<thead><tr><th>التاريخ</th><th>البيان</th><th class="num">مبلغ</th><th class="num">رصيد</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return '<tr><td>' + U.fmtDate(r.date) + '</td><td><b>' + U.esc(r.kind) + '</b><div class="tiny muted">' + U.esc(r.desc) + '</div></td>' +
            '<td class="num" style="color:' + (r.amount < 0 ? '#B3261E' : '#1B7F4D') + '">' + signed(r.amount) + '</td>' +
            '<td class="num">' + signed(r.balance) + '</td></tr>';
        }).join('') + '</tbody></table></div></div>';
    }
    html += '</div>';

    el.innerHTML = html;
    bindGo(el);

    const csv = el.querySelector('#csvW');
    if (csv) csv.addEventListener('click', function () {
      U.downloadCsv('worker-' + w.name + '.csv',
        [['التاريخ', 'النوع', 'البيان', 'المبلغ', 'الرصيد']].concat(rows.map(function (r) {
          return [r.date, r.kind, r.desc, r.amount, r.balance];
        })));
    });

    const pb = el.querySelector('#payBtn');
    if (pb) pb.addEventListener('click', function () { workerPayModal(D, w, 'payment', acc.due); });
    const ab = el.querySelector('#advBtn');
    if (ab) ab.addEventListener('click', function () { workerPayModal(D, w, 'advance', 0); });
    const lb = el.querySelector('#logBtn');
    if (lb) lb.addEventListener('click', function () { workerLogModal(D2, w); });
    const adj = el.querySelector('#adjBtn');
    if (adj) adj.addEventListener('click', function () { adjustModal(D2, w, null); });
    const ed = el.querySelector('#editW');
    if (ed) ed.addEventListener('click', function () { App.go('/workers/' + w.id + '/edit'); });
  }
};

function workerPayModal(D, w, kind, dueAmount) {
  const accOpts = D.accounts.map(function (a) {
    return { value: a.id, label: a.name + ' — ' + U.money(Model.accountBalance(D, a.id)) };
  });
  if (!accOpts.length) { UI.toast('مفيش خزنة معرّفة', 'bad'); return; }
  const title = kind === 'advance' ? 'سلفة لعامل' : 'صرف مستحقات';
  UI.formModal({
    title: title + ' — ' + w.name, submit: 'تسجيل الصرف',
    body: (dueAmount > 0 ? '<div class="form-note">الباقي المستحق: ' + U.money(dueAmount) + '</div>' : '') +
      UI.field({ label: 'المبلغ', name: 'amount', type: 'number', step: 'any', min: 0, required: true, value: kind === 'advance' ? '' : (dueAmount > 0 ? dueAmount.toFixed(2) : '') }) +
      UI.field({ label: 'من حساب', name: 'accountId', options: accOpts, required: true }) +
      UI.field({ label: 'التاريخ', name: 'date', type: 'date', value: U.today() }) +
      UI.field({ label: 'ملاحظة', name: 'note' }),
    async onSubmit(data) {
      await ProdStore.payWorker({ workerId: w.id, amount: data.amount, accountId: data.accountId, date: data.date, note: data.note, kind: kind });
      UI.toast('تم تسجيل الصرف', 'ok');
      App.refresh();
    }
  });
}

function workerLogModal(D2, w) {
  const pos = D2.productionOrders.filter(function (p) { return p.status !== 'cancelled'; });
  UI.formModal({
    title: 'يومية — ' + w.name, submit: 'تسجيل',
    body: UI.field({ label: 'أمر الإنتاج', name: 'poId', options: [{ value: '', label: 'بدون أمر' }].concat(pos.map(function (p) {
      return { value: p.id, label: p.number };
    })) }) +
      UI.fieldRow(
        { label: 'عدد الأيام / الساعات', name: 'days', type: 'number', step: 'any', min: 0, required: true, value: 1 },
        { label: 'الأجر', name: 'rate', type: 'number', step: 'any', min: 0, required: true, value: w.kind === 'monthly' ? (w.monthlySalary / 30).toFixed(2) : w.dailyRate }
      ) +
      UI.field({ label: 'التاريخ', name: 'date', type: 'date', value: U.today() }) +
      UI.field({ label: 'ملاحظة', name: 'note' }),
    async onSubmit(data) {
      await ProdStore.saveLabourLog({
        workerId: w.id, poId: data.poId, days: data.days, rate: data.rate,
        date: data.date, note: data.note
      });
      UI.toast('اتسجلت اليومية', 'ok');
      App.refresh();
    }
  });
}

function adjustModal(D2, w, assignmentId) {
  UI.formModal({
    title: 'إضافة أو خصم — ' + w.name, submit: 'اعتماد',
    body: '<div class="form-note">الخصم مش بيتطبق تلقائي من المرفوض. لازم سبب مكتوب واعتماد صريح منك.</div>' +
      UI.field({ label: 'النوع', name: 'kind', options: [{ value: 'deduction', label: 'خصم' }, { value: 'bonus', label: 'إضافة / مكافأة' }] }) +
      UI.field({ label: 'المبلغ', name: 'amount', type: 'number', step: 'any', min: 0, required: true }) +
      UI.field({ label: 'السبب', name: 'reason', required: true, placeholder: 'مثال: تلف ٥ قطع بسبب سوء تخزين' }) +
      UI.field({ label: 'التاريخ', name: 'date', type: 'date', value: U.today() }) +
      '<label class="field inline"><input type="checkbox" name="approved" value="1"><span>أوافق على ' +
      '<b>تطبيق المبلغ على حساب العامل</b> (اعتماد نهائي)</span></label>',
    async onSubmit(data) {
      await ProdStore.saveAdjustment({
        workerId: w.id, assignmentId: assignmentId || '', kind: data.kind,
        amount: data.amount, reason: data.reason, date: data.date,
        approved: !!data.approved
      });
      UI.toast('تم الاعتماد', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ الرواتب والسلف ------------------------------ */
Views.payroll = {
  title: 'الرواتب',
  async render(el, params) {
    if (!Perm.can('payroll.view')) { el.innerHTML = noPerm('payroll.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const period = params.query.period || U.today().slice(0, 7);
    const tab = params.query.tab || 'salaries';

    const monthly = D2.workers.filter(function (w) { return w.kind === 'monthly' && w.active !== false; });
    const workerPays = D.payments.filter(function (p) { return p.partyType === 'worker'; })
      .sort(function (a, b) { return (a.date + a.number) < (b.date + b.number) ? 1 : -1; });

    let html = UI.pageHeader('الرواتب والسلف', 'رواتب شهرية وسلف ومدفوعات', '');

    html += '<div class="card">' + UI.field({
      label: 'الشهر', name: 'period',
      options: U.monthOptions(12).map(function (m) { return { value: m.value, label: m.label }; }),
      value: period
    }) + '</div>';

    html += '<div class="seg">' +
      '<button class="' + (tab === 'salaries' ? 'active' : '') + '" data-tab="salaries">رواتب الشهر</button>' +
      '<button class="' + (tab === 'payments' ? 'active' : '') + '" data-tab="payments">المدفوعات</button>' +
      '<button class="' + (tab === 'dues' ? 'active' : '') + '" data-tab="dues">المستحقات</button>' +
    '</div>';

    if (tab === 'salaries') {
      if (!monthly.length) {
        html += '<div class="card">' + UI.empty('users', 'مفيش عمال براتب شهري.',
          Perm.can('work.edit') ? '<button class="btn primary sm" data-go="/workers/new">إضافة عامل</button>' : '') + '</div>';
      } else {
        html += '<div class="list">' + monthly.map(function (w) {
          const rec = D2.payroll.find(function (p) { return p.workerId === w.id && p.period === period; });
          return '<div class="list-item" style="cursor:default">' +
            '<div class="avatar">' + U.esc(U.initials(w.name)) + '</div>' +
            '<div class="main"><div class="title">' + U.esc(w.name) + '</div>' +
            '<div class="meta">' + U.money(w.monthlySalary) + ' · ' + (rec ? 'مستحق' : 'لسه') + '</div></div>' +
            '<div class="end">' + (rec
              ? UI.badge('مستحق', 'ok')
              : (Perm.can('payroll.view') ? '<button class="btn soft sm" data-accrue="' + w.id + '">استحقاق</button>' : '')) +
            '</div></div>';
        }).join('') + '</div>';
        html += '<div class="small muted center" style="margin-top:8px">الاستحقاق بيسجل الراتب كالتزام على الشركة، والصرف الفعلي من الخزنة بيتسجل من صفحة العامل.</div>';
      }
    }

    if (tab === 'payments') {
      if (!workerPays.length) {
        html += '<div class="card tight small muted center">مفيش مدفوعات للعمال.</div>';
      } else {
        html += '<div class="list">' + workerPays.slice(0, 60).map(function (p) {
          const acc = D.maps.account.get(p.accountId);
          return '<div class="list-item" style="cursor:default">' +
            '<div class="avatar" style="background:#FCEAE8;color:#B3261E">' + I.icon('arrowOut') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(p.partyName || 'عامل') + '</div>' +
            '<div class="meta">' + U.esc(p.number) + ' · ' + U.fmtDate(p.date) + ' · ' + U.esc(acc ? acc.name : '') +
            (p.wkind === 'advance' ? ' · سلفة' : '') + '</div></div>' +
            '<div class="end"><div class="amt neg">−' + U.money(p.amount) + '</div></div></div>';
        }).join('') + '</div>';
      }
    }

    if (tab === 'dues') {
      const rows = D2.workers.map(function (w) {
        return { w: w, acc: P2.workerAccount(D, D2, w.id) };
      }).filter(function (r) { return Math.abs(r.acc.due) > 0.009; })
        .sort(function (a, b) { return b.acc.due - a.acc.due; });
      if (!rows.length) {
        html += '<div class="card tight small muted center">كل حسابات العمال مصفّاة.</div>';
      } else {
        html += '<div class="list">' + rows.map(function (r) {
          return '<button class="list-item" data-go="/workers/' + r.w.id + '">' +
            '<div class="avatar">' + U.esc(U.initials(r.w.name)) + '</div>' +
            '<div class="main"><div class="title">' + U.esc(r.w.name) + '</div>' +
            '<div class="meta">' + ProdStore.kindLabel(r.w.kind) + '</div></div>' +
            '<div class="end"><div class="amt ' + (r.acc.due > 0 ? 'neg' : '') + '">' + U.money(r.acc.due) + '</div></div></button>';
        }).join('') + '</div>';
      }
    }

    el.innerHTML = html;
    bindGo(el);
    el.querySelector('[name=period]').addEventListener('change', function (e) {
      App.go('/payroll?period=' + e.target.value + '&tab=' + tab);
    });
    el.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('/payroll?period=' + period + '&tab=' + b.getAttribute('data-tab')); });
    });
    el.querySelectorAll('[data-accrue]').forEach(function (b) {
      b.addEventListener('click', async function () {
        try {
          await ProdStore.accrueSalary(b.getAttribute('data-accrue'), period);
          UI.toast('تم تسجيل استحقاق الراتب', 'ok');
          App.refresh();
        } catch (e) { UI.toast(e.message, 'bad'); }
      });
    });
  }
};
