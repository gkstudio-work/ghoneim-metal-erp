'use strict';

/* =========================================================
   Views — الإنتاج (أوامر، مراحل، حركات، لوحة متابعة)
   ========================================================= */

function noPerm(perm) {
  return '<div class="card">' + UI.empty('alert', 'مالكش صلاحية: ' + (PERM_LABEL[perm] || perm),
    '<button class="btn ghost sm" data-go="/">الرئيسية</button>') + '</div>';
}

function pctBar(pct, cls) {
  const p = Math.max(0, Math.min(100, U.num(pct)));
  return '<div class="bar"><i class="' + (cls || '') + '" style="width:' + p + '%"></i></div>';
}

function poStatusChip(po, D2) {
  if (po.status === 'cancelled') return UI.badge('ملغي', 'gray');
  if (po.status === 'done') return UI.badge('مكتمل', 'ok');
  const sum = (po.lines || []).map(function (l) { return P2.lineSummary(D2, l); });
  const any = sum.some(function (s) { return s.accepted > 0 || s.inProcess > 0; });
  if (!any) return UI.badge('لم يبدأ', 'blue');
  return UI.badge('جارٍ', 'warn');
}

/* ------------------------------ أوامر الإنتاج ------------------------------ */
Views.production = {
  title: 'الإنتاج',
  async render(el, params) {
    if (!Perm.can('prod.view')) { el.innerHTML = noPerm('prod.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const tab = params.query.tab || 'open';
    const ym = U.today().slice(0, 7);

    const pos = D2.productionOrders.slice().sort(function (a, b) {
      return (a.date + a.number) < (b.date + b.number) ? 1 : -1;
    });
    const open = pos.filter(function (p) { return p.status !== 'done' && p.status !== 'cancelled'; });
    const wip = P2.wip(D, D2);
    const delayed = P2.delayed(D2);
    const monthRejects = D2.prodEntries.filter(function (e) { return String(e.date).slice(0, 7) === ym; })
      .reduce(function (s, e) { return s + U.num(e.qtyRejected); }, 0);
    let dues = 0;
    D2.workers.forEach(function (w) { dues += Math.max(0, P2.workerAccount(D, D2, w.id).due); });

    let html = UI.pageHeader('الإنتاج', 'أوامر التشغيل والمراحل',
      Perm.can('prod.edit') ? '<button class="btn primary sm" data-go="/production/new">' + I.icon('plus') + ' أمر جديد</button>' : '');

    html += '<div class="grid2">' +
      statCard('أوامر مفتوحة', U.fmt(open.length), 'من ' + U.fmt(pos.length) + ' أمر') +
      statCard('تحت التشغيل', U.fmt(wip.qty), Perm.can('cost.view') ? U.money(wip.value) : 'كمية فقط') +
      statCard('مرفوض الشهر', U.fmt(monthRejects), 'قطعة') +
      statCard('مستحقات العمال', Perm.can('payroll.view') ? U.money(dues) : '—', Perm.can('payroll.view') ? 'غير مدفوعة' : 'محمي') +
    '</div>';

    if (delayed.length) {
      html += '<div class="section" style="margin-top:12px"><div class="alert-item bad">' + I.icon('alert') +
        '<span class="grow">' + U.count(delayed.length, 'أمر متأخر', 'أوامر متأخرة') + ' عن تاريخ التسليم</span>' +
        '<button class="link" data-tab="delayed" style="color:inherit">اعرض</button></div></div>';
    }

    html += '<div class="seg" style="margin-top:12px">' +
      '<button class="' + (tab === 'open' ? 'active' : '') + '" data-tab="open">مفتوحة</button>' +
      '<button class="' + (tab === 'all' ? 'active' : '') + '" data-tab="all">الكل</button>' +
      '<button class="' + (tab === 'delayed' ? 'active' : '') + '" data-tab="delayed">متأخرة</button>' +
    '</div>';

    let rows = pos;
    if (tab === 'open') rows = open;
    if (tab === 'delayed') rows = delayed;

    if (!rows.length) {
      html += '<div class="card">' + UI.empty('layers', 'مفيش أوامر إنتاج هنا. ابدأ بأمر إنتاج لأول صنف.',
        Perm.can('prod.edit') ? '<button class="btn primary sm" data-go="/production/new">أمر إنتاج جديد</button>' : '') + '</div>';
    } else {
      html += '<div class="list">' + rows.slice(0, 60).map(function (po) {
        const sum = (po.lines || []).map(function (l) { return P2.lineSummary(D2, l); });
        const planned = sum.reduce(function (s, x) { return s + x.planned; }, 0);
        const accepted = sum.reduce(function (s, x) { return s + x.accepted; }, 0);
        const pct = planned > 0 ? Math.round(accepted / planned * 100) : 0;
        const cust = D.maps.customer.get(po.customerId);
        const order = D.orders.find(function (o) { return o.id === po.orderId; });
        return '<button class="list-item" data-go="/production/' + po.id + '">' +
          '<div class="avatar">' + I.icon('layers') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(po.number) + ' · ' + U.esc(cust ? cust.name : (order ? order.number : 'إنتاج للمخزن')) + '</div>' +
          '<div class="meta">' + U.fmtDate(po.date) + (po.dueDate ? ' · تسليم ' + U.fmtDate(po.dueDate) : '') +
          ' · ' + pairNum(accepted, planned) + '</div>' +
          pctBar(pct) + '</div>' +
          '<div class="end">' + poStatusChip(po, D2) + '</div></button>';
      }).join('') + '</div>';
    }

    html += '<div class="section" style="margin-top:16px"><div class="section-head"><h2>إدارة</h2></div>' +
      '<div class="grid2">' +
        '<button class="btn ghost sm" data-go="/prod-reports">' + I.icon('chart') + ' تقارير الإنتاج</button>' +
        '<button class="btn ghost sm" data-go="/workers">' + I.icon('users') + ' العمال</button>' +
        '<button class="btn ghost sm" data-go="/consumables">' + I.icon('box') + ' المستهلكات</button>' +
        '<button class="btn ghost sm" data-go="/expenses">' + I.icon('wallet') + ' المصروفات</button>' +
      '</div></div>';

    el.innerHTML = html;
    bindGo(el);
    el.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { App.go('/production?tab=' + b.getAttribute('data-tab')); });
    });
  }
};

/* ------------------------------ أمر إنتاج جديد ------------------------------ */
Views.productionNew = {
  title: 'أمر إنتاج',
  async render(el, params) {
    if (!Perm.can('prod.edit')) { el.innerHTML = noPerm('prod.edit'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const editing = params.id ? D2.map.po.get(params.id) : null;

    if (!D.products.length) {
      el.innerHTML = '<div class="card">' + UI.empty('box', 'لازم تضيف منتجات الأول.',
        '<button class="btn primary sm" data-go="/products/new">إضافة منتج</button>') + '</div>';
      bindGo(el);
      return;
    }
    if (!D2.stages.length) {
      el.innerHTML = '<div class="card">' + UI.empty('layers', 'لازم تعرّف مراحل الإنتاج الأول (تشطيب، دهان، تغليف... أو أي مرحلة عندك).',
        '<button class="btn primary sm" data-go="/stages">تعريف المراحل</button>') + '</div>';
      bindGo(el);
      return;
    }

    const openOrders = D.orders.filter(function (o) { return Model.orderStatus(D, o) !== 'done'; });
    const whOpts = D.warehouses.map(function (w) { return { value: w.id, label: w.name }; });
    const prodOpts = D.products.map(function (p) { return { value: p.id, label: p.name + (p.code ? ' — ' + p.code : '') }; });

    const state = {
      type: editing ? editing.type : 'stock',
      orderId: editing ? editing.orderId : '',
      customerId: editing ? editing.customerId : '',
      date: editing ? editing.date : U.today(),
      dueDate: editing ? editing.dueDate : '',
      materialWarehouseId: editing ? editing.materialWarehouseId : (D.warehouses[0] || {}).id,
      finishedWarehouseId: editing ? editing.finishedWarehouseId : (D.warehouses[0] || {}).id,
      overheadPct: editing ? editing.overheadPct : 0,
      notes: editing ? editing.notes : '',
      lines: editing ? JSON.parse(JSON.stringify(editing.lines)) : [{ id: '', productId: '', qty: '', route: [], materials: [], est: { mat: 0, lab: 0, con: 0, oth: 0 } }]
    };
    if (!editing) state.lines[0].route = [];

    let html = UI.pageHeader(editing ? 'تعديل ' + editing.number : 'أمر إنتاج جديد', 'المراحل والتكاليف قابلة للتعديل لكل أمر', '');

    html += '<div class="card">' +
      UI.field({ label: 'نوع الأمر', name: 'type', options: [{ value: 'stock', label: 'إنتاج للمخزن' }, { value: 'customer', label: 'لأمر عميل' }], value: state.type }) +
      '<div id="orderBox"></div>' +
      UI.fieldRow(
        { label: 'التاريخ', name: 'date', type: 'date', value: state.date },
        { label: 'تاريخ التسليم المتوقع', name: 'dueDate', type: 'date', value: state.dueDate }
      ) +
      UI.fieldRow(
        { label: 'مخزن المواد الخام', name: 'materialWarehouseId', options: whOpts, value: state.materialWarehouseId },
        { label: 'مخزن المنتج التام', name: 'finishedWarehouseId', options: whOpts, value: state.finishedWarehouseId }
      ) +
      UI.field({
        label: 'نسبة المصاريف غير المباشرة %', name: 'overheadPct', type: 'number', inputmode: 'decimal',
        step: 'any', min: 0, value: state.overheadPct, hint: 'تتوزع على تكلفة الأمر (كهرباء وإيجار وصيانة) — سيبها صفر لو مش عايز توزيع'
      }) +
      UI.field({ label: 'ملاحظات', name: 'notes', type: 'textarea', value: state.notes }) +
    '</div>';

    html += '<div class="section" style="margin-top:12px"><div class="section-head"><h2>أصناف الأمر</h2>' +
      '<button class="link" id="addLine">+ صنف</button></div><div id="linesBox"></div></div>';

    html += '<div class="sticky-save"><button class="btn primary block" id="savePo">' + (editing ? 'حفظ التعديل' : 'إنشاء الأمر') + '</button></div>';

    el.innerHTML = html;

    function orderBox() {
      const box = el.querySelector('#orderBox');
      if (state.type !== 'customer') { box.innerHTML = ''; return; }
      box.innerHTML = UI.field({
        label: 'أمر البيع', name: 'orderId',
        options: [{ value: '', label: 'بدون أمر بيع' }].concat(openOrders.map(function (o) {
          const c = D.maps.customer.get(o.customerId);
          return { value: o.id, label: o.number + ' — ' + (c ? c.name : '') };
        })), value: state.orderId
      });
      const sel = box.querySelector('[name=orderId]');
      sel.addEventListener('change', function () {
        state.orderId = sel.value;
        const o = D.orders.find(function (x) { return x.id === sel.value; });
        state.customerId = o ? o.customerId : '';
        paintLines();
      });
    }

    function estFor(productId, materials) {
      let mat = 0;
      (materials || []).forEach(function (m) {
        if (m.productId) mat += U.num(m.qtyPerUnit) * Model.costOf(D, m.productId);
      });
      if (!materials || !materials.length) return { mat: 0, lab: 0, con: 0, oth: 0 };
      return { mat: mat, lab: 0, con: 0, oth: 0 };
    }

    function lastEstimate(productId, stageId) {
      const pos = D2.productionOrders.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
      for (const po of pos) {
        for (const l of (po.lines || [])) {
          if (l.productId === productId && l.est && (U.num(l.est.lab) || U.num(l.est.con))) return l.est;
        }
      }
      return null;
    }

    function lastRate(productId, stageId) {
      const rows = D2.assignments.filter(function (a) { return a.productId === productId && a.stageId === stageId; })
        .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
      return rows.length ? U.num(rows[0].ratePerUnit) : null;
    }

    function paintLines() {
      const box = el.querySelector('#linesBox');
      box.innerHTML = state.lines.map(function (l, i) {
        const routeNames = (l.route || []).map(function (sid) {
          return '<span class="chip">' + U.esc(P2.stageName(D2, sid)) + '<button type="button" data-rm-stage="' + i + ':' + sid + '">×</button></span>';
        }).join('');
        const matRows = (l.materials || []).map(function (m, mi) {
          return '<div class="line-row mat-row">' +
            '<select data-mat-prod="' + i + ':' + mi + '">' +
              '<option value="">مادة خام</option>' +
              D.products.map(function (p) {
                return '<option value="' + p.id + '"' + (m.productId === p.id ? ' selected' : '') + '>' + U.esc(p.name) + '</option>';
              }).join('') +
            '</select>' +
            '<input data-mat-qty="' + i + ':' + mi + '" type="number" inputmode="decimal" step="any" min="0" placeholder="لكل وحدة" value="' + U.esc(m.qtyPerUnit || '') + '">' +
            '<button type="button" class="del" data-rm-mat="' + i + ':' + mi + '">' + I.icon('x') + '</button>' +
          '</div>';
        }).join('');

        const prodName = l.productId ? (D.maps.product.get(l.productId) || {}).name : '';
        return '<div class="card po-line" data-line="' + i + '">' +
          '<div class="row between" style="margin-bottom:8px"><b>صنف ' + (i + 1) + '</b>' +
            (state.lines.length > 1 ? '<button class="link" data-rm-line="' + i + '">حذف</button>' : '') + '</div>' +
          '<div class="form-row">' +
            '<label class="field"><span>المنتج</span><select data-prod="' + i + '">' +
              '<option value="">اختر</option>' + prodOpts.map(function (o) {
                return '<option value="' + o.value + '"' + (l.productId === o.value ? ' selected' : '') + '>' + U.esc(o.label) + '</option>';
              }).join('') + '</select></label>' +
            '<label class="field"><span>الكمية</span><input data-qty="' + i + '" type="number" inputmode="decimal" step="any" min="0" value="' + U.esc(l.qty) + '"></label>' +
          '</div>' +
          '<div class="field"><span>خط الإنتاج (بالترتيب)</span>' +
            '<div class="chips">' + (routeNames || '<span class="tiny muted">اختار المراحل من القائمة تحت</span>') + '</div>' +
            '<div class="row" style="margin-top:6px"><select data-stage-pick="' + i + '" style="flex:1">' +
              '<option value="">أضف مرحلة…</option>' + D2.stages.filter(function (s) { return s.active !== false; }).map(function (s) {
                return '<option value="' + s.id + '">' + U.esc(s.name) + '</option>';
              }).join('') + '</select></div>' +
          '</div>' +
          '<details class="est-box"><summary>المواد الخام والتكلفة التقديرية</summary>' +
            '<div class="mats">' + matRows + '</div>' +
            '<button type="button" class="btn ghost sm block" data-add-mat="' + i + '">+ مادة خام</button>' +
            '<div class="form-row" style="margin-top:8px">' +
              '<label class="field"><span>مواد / وحدة</span><input data-est="mat:' + i + '" type="number" step="any" min="0" value="' + U.fmt(U.num(l.est && l.est.mat)) + '" readonly></label>' +
              '<label class="field"><span>عمالة / وحدة</span><input data-est="lab:' + i + '" type="number" step="any" min="0" value="' + U.esc(U.num(l.est && l.est.lab)) + '"></label>' +
            '</div>' +
            '<div class="form-row">' +
              '<label class="field"><span>مستهلكات / وحدة</span><input data-est="con:' + i + '" type="number" step="any" min="0" value="' + U.esc(U.num(l.est && l.est.con)) + '"></label>' +
              '<label class="field"><span>مصاريف أخرى / وحدة</span><input data-est="oth:' + i + '" type="number" step="any" min="0" value="' + U.esc(U.num(l.est && l.est.oth)) + '"></label>' +
            '</div>' +
            (prodName ? '<button type="button" class="btn soft sm block" data-fill-est="' + i + '">املأ من آخر أمر لنفس الصنف</button>' : '') +
            '<div class="tiny muted" style="margin-top:6px">التقدير بيتحفظ وقت الإنشاء — تغيير الأسعار بعد كده مش بيغيّره.</div>' +
          '</details>' +
        '</div>';
      }).join('');

      /* bind */
      box.querySelectorAll('[data-prod]').forEach(function (s) {
        s.addEventListener('change', function () {
          const i = +s.getAttribute('data-prod');
          state.lines[i].productId = s.value;
          if (!state.lines[i].route || !state.lines[i].route.length) {
            state.lines[i].route = P2.routeFor(D2, s.value);
          }
          state.lines[i].est = Object.assign({}, state.lines[i].est, estFor(s.value, state.lines[i].materials));
          paintLines();
        });
      });
      box.querySelectorAll('[data-qty]').forEach(function (inp) {
        inp.addEventListener('input', function () { state.lines[+inp.getAttribute('data-qty')].qty = inp.value; });
      });
      box.querySelectorAll('[data-stage-pick]').forEach(function (s) {
        s.addEventListener('change', function () {
          const i = +s.getAttribute('data-stage-pick');
          if (!s.value) return;
          state.lines[i].route = (state.lines[i].route || []).concat([s.value]);
          paintLines();
        });
      });
      box.querySelectorAll('[data-rm-stage]').forEach(function (b) {
        b.addEventListener('click', function () {
          const parts = b.getAttribute('data-rm-stage').split(':');
          const i = +parts[0], sid = parts[1];
          state.lines[i].route = state.lines[i].route.filter(function (x) { return x !== sid; });
          paintLines();
        });
      });
      box.querySelectorAll('[data-add-mat]').forEach(function (b) {
        b.addEventListener('click', function () {
          const i = +b.getAttribute('data-add-mat');
          state.lines[i].materials = (state.lines[i].materials || []).concat([{ productId: '', qtyPerUnit: '' }]);
          paintLines();
        });
      });
      box.querySelectorAll('[data-rm-mat]').forEach(function (b) {
        b.addEventListener('click', function () {
          const p = b.getAttribute('data-rm-mat').split(':');
          state.lines[+p[0]].materials.splice(+p[1], 1);
          paintLines();
        });
      });
      box.querySelectorAll('[data-mat-prod]').forEach(function (s) {
        s.addEventListener('change', function () {
          const p = s.getAttribute('data-mat-prod').split(':');
          state.lines[+p[0]].materials[+p[1]].productId = s.value;
          state.lines[+p[0]].est = Object.assign({}, state.lines[+p[0]].est, estFor(state.lines[+p[0]].productId, state.lines[+p[0]].materials));
          paintLines();
        });
      });
      box.querySelectorAll('[data-mat-qty]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          const p = inp.getAttribute('data-mat-qty').split(':');
          state.lines[+p[0]].materials[+p[1]].qtyPerUnit = inp.value;
        });
        inp.addEventListener('change', function () {
          const p = inp.getAttribute('data-mat-qty').split(':');
          const li = +p[0];
          state.lines[li].est = Object.assign({}, state.lines[li].est, estFor(state.lines[li].productId, state.lines[li].materials));
          paintLines();
        });
      });
      box.querySelectorAll('[data-est]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          const p = inp.getAttribute('data-est').split(':');
          state.lines[+p[1]].est = state.lines[+p[1]].est || {};
          state.lines[+p[1]].est[p[0]] = U.num(inp.value);
        });
      });
      box.querySelectorAll('[data-fill-est]').forEach(function (b) {
        b.addEventListener('click', function () {
          const i = +b.getAttribute('data-fill-est');
          const last = lastEstimate(state.lines[i].productId);
          if (!last) { UI.toast('مفيش أمر سابق لنفس الصنف', 'bad'); return; }
          state.lines[i].est = { mat: U.num(state.lines[i].est.mat), lab: U.num(last.lab), con: U.num(last.con), oth: U.num(last.oth) };
          paintLines();
          UI.toast('اتملى من آخر أمر', 'ok');
        });
      });
      box.querySelectorAll('[data-rm-line]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.lines.splice(+b.getAttribute('data-rm-line'), 1);
          paintLines();
        });
      });
    }

    el.querySelector('[name=type]').addEventListener('change', function (e) {
      state.type = e.target.value;
      if (state.type !== 'customer') { state.orderId = ''; state.customerId = ''; }
      orderBox();
    });
    el.querySelector('[name=date]').addEventListener('change', function (e) { state.date = e.target.value; });
    el.querySelector('[name=dueDate]').addEventListener('change', function (e) { state.dueDate = e.target.value; });
    el.querySelector('[name=materialWarehouseId]').addEventListener('change', function (e) { state.materialWarehouseId = e.target.value; });
    el.querySelector('[name=finishedWarehouseId]').addEventListener('change', function (e) { state.finishedWarehouseId = e.target.value; });
    el.querySelector('[name=overheadPct]').addEventListener('input', function (e) { state.overheadPct = e.target.value; });
    el.querySelector('[name=notes]').addEventListener('input', function (e) { state.notes = e.target.value; });
    el.querySelector('#addLine').addEventListener('click', function () {
      state.lines.push({ id: '', productId: '', qty: '', route: [], materials: [], est: { mat: 0, lab: 0, con: 0, oth: 0 } });
      paintLines();
    });

    el.querySelector('#savePo').addEventListener('click', async function () {
      const btn = el.querySelector('#savePo');
      btn.disabled = true;
      try {
        const po = await ProdStore.saveProductionOrder(state, editing ? editing.id : null);
        UI.toast(editing ? 'تم حفظ التعديل' : 'تم إنشاء الأمر ' + po.number, 'ok');
        App.go('/production/' + po.id);
      } catch (e) {
        UI.toast(e.message || 'حصل خطأ', 'bad');
        btn.disabled = false;
      }
    });

    orderBox();
    paintLines();
  }
};

/* ------------------------------ تفاصيل أمر إنتاج ------------------------------ */
Views.productionDetail = {
  title: 'أمر إنتاج',
  async render(el, params) {
    if (!Perm.can('prod.view')) { el.innerHTML = noPerm('prod.view'); bindGo(el); return; }
    const D = await Model.load(true);
    const D2 = await P2.load(true);
    const po = D2.map.po.get(params.id);
    if (!po) { el.innerHTML = UI.empty('layers', 'الأمر غير موجود'); return; }

    const sum = P2.poSummary(D, D2, po);
    const cust = D.maps.customer.get(po.customerId);
    const order = D.orders.find(function (o) { return o.id === po.orderId; });
    const entries = D2.prodEntries.filter(function (e) { return e.poId === po.id; })
      .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
    const assigns = D2.assignments.filter(function (a) { return a.poId === po.id; });
    const expenses = D2.expenses.filter(function (e) { return e.poId === po.id; });
    const consumption = D2.consumption.filter(function (c) { return c.poId === po.id; });

    let html = '<div class="card">' +
      '<div class="row between"><div><h2 style="font-size:19px;font-weight:800">' + U.esc(po.number) + '</h2>' +
      '<div class="small muted">' + U.esc(po.type === 'customer' ? (cust ? cust.name : 'عميل') : 'إنتاج للمخزن') +
      (order ? ' · ' + U.esc(order.number) : '') + ' · ' + U.fmtDate(po.date) + '</div></div>' +
      poStatusChip(po, D2) + '</div>' +
      '<div class="divider"></div>' +
      '<div class="kv"><span class="k">مخزن المواد</span><span class="v">' + U.esc((D.maps.warehouse.get(po.materialWarehouseId) || {}).name || '—') + '</span></div>' +
      '<div class="kv"><span class="k">مخزن المنتج التام</span><span class="v">' + U.esc((D.maps.warehouse.get(po.finishedWarehouseId) || {}).name || '—') + '</span></div>' +
      '<div class="kv"><span class="k">تاريخ التسليم المتوقع</span><span class="v">' + U.fmtDate(po.dueDate) + '</span></div>' +
      '<div class="kv"><span class="k">التقدم</span><span class="v">' + pairNum(sum.accepted, sum.planned) + ' — ' + sum.pct + '%</span></div>' +
      pctBar(sum.pct) +
      (po.notes ? '<div class="tiny muted" style="margin-top:8px">' + U.esc(po.notes) + '</div>' : '') +
    '</div>';

    /* الأصناف والمراحل */
    sum.lines.forEach(function (x) {
      const line = x.line, s = x.sum;
      const pr = D.maps.product.get(line.productId);
      html += '<div class="section" style="margin-top:14px"><div class="section-head"><h2>' + U.esc(pr ? pr.name : 'صنف') + '</h2>' +
        '<span class="tiny muted">' + pairNum(s.accepted, s.planned) + '</span></div>' +
        '<div class="card tight">' +
        '<div class="row between" style="margin-bottom:6px"><span class="small muted">المراحل</span>' +
        '<span class="small">مرفوض: <b>' + U.fmt(s.rejected) + '</b> · تحت التشغيل: <b>' + U.fmt(s.inProcess) + '</b></span></div>' +
        '<div class="stages">' + s.progress.map(function (p, idx) {
          const avail = P2.availableFor(D2, line, idx);
          return '<div class="stage-row">' +
            '<div class="stage-name">' + U.esc(p.name) + '</div>' +
            '<div class="stage-nums">داخل ' + U.fmt(p.entered) + ' · مقبول <b>' + U.fmt(p.accepted) + '</b> · مرفوض ' + U.fmt(p.rejected) + '</div>' +
            '<div class="stage-actions">' +
              (Perm.can('prod.post') && (avail > 0 || p.inProcess > 0)
                ? '<button class="btn soft sm" data-entry="' + line.id + ':' + idx + '">تسجيل</button>' : '') +
              (Perm.can('work.edit') ? '<button class="btn ghost sm" data-assign="' + line.id + ':' + p.stageId + '">تعيين عامل</button>' : '') +
            '</div>' +
            '<div class="tiny muted">متاح للدخول: ' + U.fmt(avail) + '</div>' +
          '</div>';
        }).join('') + '</div>' +
        (s.remaining > 0 ? '<div class="tiny muted" style="margin-top:6px">متبقي على آخر مرحلة: ' + U.fmt(s.remaining) + '</div>' : '') +
        '</div></div>';
    });

    /* التكاليف */
    if (Perm.can('cost.view')) {
      html += '<div class="section" style="margin-top:14px"><div class="section-head"><h2>التكلفة الفعلية</h2>' +
        '<button class="link" data-go="/prod-reports">التقارير</button></div>' +
        '<div class="card tight">' +
        '<div class="kv"><span class="k">مواد خام</span><span class="v">' + U.money(sum.material) + '</span></div>' +
        '<div class="kv"><span class="k">عمالة (مقطوعية + أيام)</span><span class="v">' + U.money(sum.labour) + '</span></div>' +
        '<div class="kv"><span class="k">مستهلكات</span><span class="v">' + U.money(sum.consumables) + '</span></div>' +
        '<div class="kv"><span class="k">مصروفات مباشرة على الأمر</span><span class="v">' + U.money(sum.poDirect) + '</span></div>' +
        '<div class="kv"><span class="k">مصاريف غير مباشرة (' + U.fmt(po.overheadPct) + '%)</span><span class="v">' + U.money(sum.overhead) + '</span></div>' +
        '<div class="kv"><span class="k"><b>إجمالي التكلفة</b></span><span class="v">' + U.money(sum.total) + '</span></div>' +
        '<div class="kv"><span class="k">تكلفة الوحدة المقبولة</span><span class="v">' + U.money(sum.unit) + '</span></div>' +
        '<div class="kv"><span class="k">التقديري</span><span class="v">' + U.money(sum.est) + '</span></div>' +
        '<div class="kv"><span class="k">الفرق (فعلي − تقديري)</span><span class="v" style="color:' +
          (sum.variance > 0 ? '#B3261E' : '#1B7F4D') + '">' + U.money(sum.variance) + '</span></div>' +
        '<div class="tiny muted" style="margin-top:8px">التكلفة محسوبة من الحركات الفعلية، ومش بتتغير لما أسعار الشراء أو أجور العمال تتغير بعد كده.</div>' +
        '</div></div>';
    }

    /* إجراءات */
    html += '<div class="section" style="margin-top:14px"><div class="btn-row">' +
      (Perm.can('prod.post') ? '<button class="btn ghost sm" id="consumeBtn">' + I.icon('box') + ' استهلاك</button>' : '') +
      (Perm.can('fin.edit') ? '<button class="btn ghost sm" id="expenseBtn">' + I.icon('wallet') + ' مصروف</button>' : '') +
      (Perm.can('work.edit') ? '<button class="btn ghost sm" id="labourBtn">' + I.icon('users') + ' يومية</button>' : '') +
    '</div></div>';

    /* التعيينات */
    if (assigns.length) {
      html += '<div class="section"><div class="section-head"><h2>تعيينات العمال</h2></div><div class="list">' +
        assigns.map(function (a) {
          const w = D2.map.worker.get(a.workerId);
          const st = P2.assignmentStats(D2, a);
          return '<button class="list-item" data-assign-open="' + a.id + '">' +
            '<div class="avatar">' + U.esc(U.initials(w ? w.name : '؟')) + '</div>' +
            '<div class="main"><div class="title">' + U.esc(w ? w.name : 'عامل') + ' · ' + U.esc(P2.stageName(D2, a.stageId)) + '</div>' +
            '<div class="meta">مقبول ' + pairNum(st.accepted, a.qtyAssigned) + ' · ' + U.fmt(st.rate) + '/وحدة' +
            (st.rejected ? ' · مرفوض ' + U.fmt(st.rejected) : '') + '</div></div>' +
            '<div class="end"><div class="amt">' + U.money(st.earned) + '</div></div></button>';
        }).join('') + '</div></div>';
    }

    /* المصروفات والمستهلكات */
    if (consumption.length) {
      html += '<div class="section"><div class="section-head"><h2>المستهلكات المصروفة</h2></div><div class="list">' +
        consumption.map(function (c) {
          const cc = D2.map.consumable.get(c.consumableId);
          return '<div class="list-item" style="cursor:default"><div class="avatar">' + I.icon('box') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(cc ? cc.name : 'مستهلك') + '</div>' +
            '<div class="meta">' + U.fmt(c.qty) + ' ' + U.esc(cc ? cc.unit : '') + ' · ' + U.fmtDate(c.date) + '</div></div>' +
            '<div class="end"><div class="amt">' + U.money(c.qty * c.unitCost) + '</div></div></div>';
        }).join('') + '</div></div>';
    }
    if (expenses.length) {
      html += '<div class="section"><div class="section-head"><h2>مصروفات على الأمر</h2></div><div class="list">' +
        expenses.map(function (x) {
          return '<div class="list-item" style="cursor:default"><div class="avatar">' + I.icon('wallet') + '</div>' +
            '<div class="main"><div class="title">' + U.esc(x.category) + '</div>' +
            '<div class="meta">' + U.fmtDate(x.date) + (x.note ? ' · ' + U.esc(x.note) : '') + '</div></div>' +
            '<div class="end"><div class="amt neg">−' + U.money(x.amount) + '</div></div></div>';
        }).join('') + '</div></div>';
    }

    /* سجل الحركات */
    html += '<div class="section"><div class="section-head"><h2>حركات الإنتاج</h2>' +
      '<span class="tiny muted">' + U.count(entries.length, 'حركة', 'حركات') + '</span></div>';
    if (!entries.length) {
      html += '<div class="card tight small muted center">لسه مفيش حركات — ابدأ بتسجيل أول مرحلة.</div>';
    } else {
      html += '<div class="list">' + entries.slice(0, 25).map(function (e) {
        const w = D2.map.worker.get(e.workerId);
        return '<div class="list-item" style="cursor:default"><div class="avatar">' + I.icon('layers') + '</div>' +
          '<div class="main"><div class="title">' + U.esc(P2.stageName(D2, e.stageId)) + '</div>' +
          '<div class="meta">' + U.fmtDate(e.date) + ' · داخل ' + U.fmt(e.qtyIn) + ' · مقبول ' + U.fmt(e.qtyAccepted) +
          (e.qtyRejected ? ' · مرفوض ' + U.fmt(e.qtyRejected) : '') + (w ? ' · ' + U.esc(w.name) : '') + '</div></div></div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    /* أزرار الأمر */
    if (po.status !== 'cancelled' && Perm.can('prod.edit')) {
      const hasEntries = entries.length > 0;
      html += '<div class="section"><div class="btn-row">' +
        (hasEntries ? '' : '<button class="btn ghost sm" id="editPo">تعديل</button>') +
        '<button class="btn danger sm" id="cancelPo">إلغاء الأمر</button>' +
      '</div></div>';
    }

    el.innerHTML = html;
    bindGo(el);

    el.querySelectorAll('[data-entry]').forEach(function (b) {
      b.addEventListener('click', function () {
        const p = b.getAttribute('data-entry').split(':');
        stageEntryModal(po, p[0], +p[1], D, D2);
      });
    });
    el.querySelectorAll('[data-assign]').forEach(function (b) {
      b.addEventListener('click', function () {
        const p = b.getAttribute('data-assign').split(':');
        assignmentModal(po, p[0], p[1], D2);
      });
    });
    el.querySelectorAll('[data-assign-open]').forEach(function (b) {
      b.addEventListener('click', function () { assignmentSheet(b.getAttribute('data-assign-open'), D, D2); });
    });

    const cb = el.querySelector('#consumeBtn');
    if (cb) cb.addEventListener('click', function () { consumeModal(po, D, D2); });
    const eb = el.querySelector('#expenseBtn');
    if (eb) eb.addEventListener('click', function () { expenseModal(po, D); });
    const lb = el.querySelector('#labourBtn');
    if (lb) lb.addEventListener('click', function () { labourModal(po, D2); });

    const editBtn = el.querySelector('#editPo');
    if (editBtn) editBtn.addEventListener('click', function () { App.go('/production/' + po.id + '/edit'); });
    const cancelBtn = el.querySelector('#cancelPo');
    if (cancelBtn) cancelBtn.addEventListener('click', function () {
      UI.confirm({
        title: 'إلغاء أمر الإنتاج', message: 'الأمر هيتقفل ومش هينفع تسجل عليه حركات. متأكد؟',
        ok: 'إلغاء الأمر', danger: true
      }).then(async function (ok) {
        if (!ok) return;
        try { await ProdStore.setProductionStatus(po.id, 'cancelled'); UI.toast('تم إلغاء الأمر', 'ok'); App.refresh(); }
        catch (e) { UI.toast(e.message, 'bad'); }
      });
    });
  }
};

/* ------------------------------ تسجيل حركة مرحلة ------------------------------ */
function stageEntryModal(po, lineId, idx, D, D2) {
  const line = po.lines.find(function (l) { return l.id === lineId; });
  if (!line) return;
  const stageId = (line.route || [])[idx];
  const avail = P2.availableFor(D2, line, idx);
  const assigns = D2.assignments.filter(function (a) { return a.lineId === lineId && a.stageId === stageId; });
  const workers = D2.workers.filter(function (w) { return w.active !== false; });
  const pr = D.maps.product.get(line.productId);

  const assignOpts = [{ value: '', label: 'بدون تعيين (مش على حساب عامل)' }].concat(assigns.map(function (a) {
    const w = D2.map.worker.get(a.workerId);
    const st = P2.assignmentStats(D2, a);
    return { value: a.id, label: (w ? w.name : 'عامل') + ' — متبقي ' + U.fmt(st.remainingQty) + ' × ' + U.fmt(a.ratePerUnit) };
  }));

  const progRow = P2.lineProgress(D2, line)[idx] || { inProcess: 0 };
  let body = '<div class="form-note">' + U.esc(pr ? pr.name : 'صنف') + ' · مرحلة ' + U.esc(P2.stageName(D2, stageId)) +
    ' · المتاح للدخول ' + U.fmt(avail) + ' · تحت التشغيل في المرحلة ' + U.fmt(progRow.inProcess) + '</div>';
  if (avail <= 0 && progRow.inProcess > 0) {
    body += '<div class="form-note">مفيش كمية جديدة تدخل المرحلة. سيب «الكمية الداخلة» صفر واكتب المقبول والمرفوض من الكمية اللي تحت التشغيل.</div>';
  }
  body += UI.fieldRow(
    { label: 'الكمية الداخلة', name: 'qtyIn', type: 'number', inputmode: 'decimal', step: 'any', min: 0, required: true, value: avail },
    { label: 'التاريخ', name: 'date', type: 'date', value: U.today(), required: true }
  );
  body += UI.fieldRow(
    { label: 'المقبول', name: 'qtyAccepted', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: avail },
    { label: 'المرفوض', name: 'qtyRejected', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: 0 }
  );
  body += UI.field({
    label: 'التعيين (حساب العامل)', name: 'assignmentId', options: assignOpts,
    value: assigns.length === 1 ? assigns[0].id : '',
    hint: assigns.length ? 'لو الحركة مش على تعيين، مش هتتحسب على أجر العامل' : 'مفيش تعيين على المرحلة دي — الحركة مش هتتحسب على أجر حد'
  });
  body += UI.field({ label: 'العامل (لو مش على تعيين)', name: 'workerId', options: [{ value: '', label: 'بدون' }].concat(workers.map(function (w) { return { value: w.id, label: w.name }; })) });
  body += UI.field({ label: 'ملاحظة', name: 'note', placeholder: 'سبب الرفض أو أي ملاحظة' });
  body += '<div class="tiny muted">المرفوض مش بيتخصم من أجر العامل تلقائيًا — الخصم بيحتاج اعتماد من صفحة العامل.</div>';

  UI.formModal({
    title: 'تسجيل حركة إنتاج',
    submit: 'تسجيل',
    body: body,
    async onSubmit(data) {
      await ProdStore.postStageEntry({
        poId: po.id, lineId: lineId, stageId: stageId,
        qtyIn: data.qtyIn, qtyAccepted: data.qtyAccepted, qtyRejected: data.qtyRejected,
        assignmentId: data.assignmentId, workerId: data.workerId,
        date: data.date, note: data.note
      });
      UI.toast('اتسجلت الحركة', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ تعيين عامل ------------------------------ */
function assignmentModal(po, lineId, stageId, D2) {
  const line = po.lines.find(function (l) { return l.id === lineId; });
  if (!line) return;
  const workers = D2.workers.filter(function (w) { return w.active !== false; });
  if (!workers.length) { UI.toast('ضيف العمال الأول', 'bad'); return; }
  const idx = (line.route || []).indexOf(stageId);
  const avail = P2.availableFor(D2, line, idx);
  const last = D2.assignments.filter(function (a) { return a.productId === line.productId && a.stageId === stageId; })
    .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; })[0];

  let body = '<div class="form-note">' + U.esc(P2.stageName(D2, stageId)) + ' · المتاح ' + U.fmt(avail) +
    (last ? ' · آخر سعر لنفس الصنف والمرحلة: ' + U.fmt(last.ratePerUnit) : '') + '</div>';
  body += UI.field({ label: 'العامل', name: 'workerId', required: true, options: workers.map(function (w) { return { value: w.id, label: w.name + ' — ' + ProdStore.kindLabel(w.kind) }; }) });
  body += UI.fieldRow(
    { label: 'الكمية المطلوبة', name: 'qtyAssigned', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: avail > 0 ? avail : '', required: true },
    { label: 'سعر الوحدة', name: 'ratePerUnit', type: 'number', inputmode: 'decimal', step: 'any', min: 0, value: last ? last.ratePerUnit : '', required: true }
  );
  body += UI.field({ label: 'تاريخ التعيين', name: 'date', type: 'date', value: U.today() });
  body += UI.field({ label: 'ملاحظة', name: 'note' });

  UI.formModal({
    title: 'تعيين عامل على المرحلة', submit: 'تعيين', body: body,
    async onSubmit(data) {
      await ProdStore.saveAssignment({
        poId: po.id, lineId: lineId, stageId: stageId, workerId: data.workerId,
        qtyAssigned: data.qtyAssigned, ratePerUnit: data.ratePerUnit,
        date: data.date, note: data.note
      });
      UI.toast('تم التعيين', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ ورقة التعيين ------------------------------ */
function assignmentSheet(id, D, D2) {
  const a = D2.assignments.find(function (x) { return x.id === id; });
  if (!a) return;
  const w = D2.map.worker.get(a.workerId);
  const st = P2.assignmentStats(D2, a);
  const entries = D2.prodEntries.filter(function (e) { return e.assignmentId === a.id; });
  const adj = D2.adjustments.filter(function (x) { return x.assignmentId === a.id; });

  let body = '<div class="kv"><span class="k">العامل</span><span class="v">' + U.esc(w ? w.name : '—') + '</span></div>' +
    '<div class="kv"><span class="k">المرحلة</span><span class="v">' + U.esc(P2.stageName(D2, a.stageId)) + '</span></div>' +
    '<div class="kv"><span class="k">الكمية المطلوبة</span><span class="v">' + U.fmt(a.qtyAssigned) + '</span></div>' +
    '<div class="kv"><span class="k">المقبول</span><span class="v">' + U.fmt(st.accepted) + '</span></div>' +
    '<div class="kv"><span class="k">المرفوض</span><span class="v">' + U.fmt(st.rejected) + '</span></div>' +
    '<div class="kv"><span class="k">سعر الوحدة</span><span class="v">' + U.money(st.rate) + '</span></div>' +
    '<div class="kv"><span class="k">الأجر الأساسي</span><span class="v">' + U.money(st.base) + '</span></div>' +
    '<div class="kv"><span class="k">إضافات معتمدة</span><span class="v">' + U.money(st.bonus) + '</span></div>' +
    '<div class="kv"><span class="k">خصومات معتمدة</span><span class="v">' + U.money(st.deduction) + '</span></div>' +
    '<div class="kv"><span class="k"><b>المستحق</b></span><span class="v">' + U.money(st.earned) + '</span></div>';

  if (adj.length) {
    body += '<div class="divider"></div><div class="small muted">الخصومات والإضافات</div>' +
      adj.map(function (x) {
        return '<div class="kv"><span class="k">' + U.esc(x.kind === 'bonus' ? 'إضافة' : 'خصم') + ' — ' + U.esc(x.reason) + '</span>' +
          '<span class="v">' + U.money(x.amount) + '</span></div>';
      }).join('');
  }
  body += '<div class="divider"></div><div class="small muted">حركات</div>' +
    (entries.length ? entries.map(function (e) {
      return '<div class="kv"><span class="k">' + U.fmtDate(e.date) + '</span><span class="v">داخل ' + U.fmt(e.qtyIn) +
        ' · مقبول ' + U.fmt(e.qtyAccepted) + ' · مرفوض ' + U.fmt(e.qtyRejected) + '</span></div>';
    }).join('') : '<div class="tiny muted">مفيش حركات على التعيين</div>');

  UI.formModal({
    title: 'تعيين ' + U.esc(w ? w.name : ''),
    submit: 'تعديل السعر',
    body: body + '<div class="divider"></div>' +
      UI.field({ label: 'سعر جديد للوحدة', name: 'rate', type: 'number', step: 'any', min: 0, value: st.rate, hint: 'السعر الجديد بيسري على الحركات اللي جاية — الحركات اللي اتسجلت بتفضل بسعرها' }) +
      UI.field({ label: 'سبب التعديل', name: 'reason' }),
    async onSubmit(data) {
      if (U.num(data.rate) === st.rate) return;
      await ProdStore.updateAssignmentRate(a.id, data.rate, data.reason);
      UI.toast('تم تعديل السعر', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ استهلاك مستهلك ------------------------------ */
function consumeModal(po, D, D2) {
  if (!D2.consumables.length) { UI.toast('ضيف المستهلكات الأول', 'bad'); return; }
  const lineOpts = [{ value: '', label: 'على الأمر عمومًا' }].concat((po.lines || []).map(function (l) {
    const pr = D.maps.product.get(l.productId);
    return { value: l.id, label: pr ? pr.name : 'صنف' };
  }));
  const stageOpts = [{ value: '', label: 'بدون مرحلة' }].concat(D2.stages.map(function (s) { return { value: s.id, label: s.name }; }));
  let body = UI.field({ label: 'المستهلك', name: 'consumableId', required: true, options: D2.consumables.map(function (c) {
    return { value: c.id, label: c.name + ' — المتاح ' + U.fmt(ProdStore.consumableStock(D2, c.id)) + ' ' + (c.unit || '') };
  }) });
  body += UI.fieldRow(
    { label: 'الكمية', name: 'qty', type: 'number', step: 'any', min: 0, required: true },
    { label: 'التاريخ', name: 'date', type: 'date', value: U.today() }
  );
  body += UI.fieldRow(
    { label: 'الصنف', name: 'lineId', options: lineOpts },
    { label: 'المرحلة', name: 'stageId', options: stageOpts }
  );
  body += UI.field({ label: 'ملاحظة', name: 'note' });

  UI.formModal({
    title: 'استهلاك مستهلك على ' + po.number, submit: 'تسجيل الاستهلاك', body: body,
    async onSubmit(data) {
      await ProdStore.consume({
        poId: po.id, lineId: data.lineId, stageId: data.stageId,
        consumableId: data.consumableId, qty: data.qty, date: data.date, note: data.note
      });
      UI.toast('اتسجل الاستهلاك', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ مصروف على الأمر ------------------------------ */
function expenseModal(po, D) {
  const cats = ['كهرباء', 'إيجار', 'صيانة', 'نقل', 'أخرى'];
  const accOpts = [{ value: '', label: 'بدون دفع من الخزنة' }].concat(D.accounts.map(function (a) {
    return { value: a.id, label: a.name + ' — ' + U.money(Model.accountBalance(D, a.id)) };
  }));
  let body = UI.field({ label: 'بند المصروف', name: 'category', options: cats.map(function (c) { return { value: c, label: c }; }), required: true }) +
    UI.fieldRow(
      { label: 'المبلغ', name: 'amount', type: 'number', step: 'any', min: 0, required: true },
      { label: 'التاريخ', name: 'date', type: 'date', value: U.today() }
    ) +
    UI.field({ label: 'الدفع من', name: 'accountId', options: accOpts, hint: 'لو اخترت خزنة، هيتسجل صرف في الخزنة كمان' }) +
    UI.field({ label: 'ملاحظة', name: 'note' });

  UI.formModal({
    title: 'مصروف مباشر على ' + po.number, submit: 'تسجيل', body: body,
    async onSubmit(data) {
      await ProdStore.saveExpense({
        category: data.category, amount: data.amount, date: data.date,
        accountId: data.accountId, note: data.note, poId: po.id
      });
      UI.toast('اتسجل المصروف', 'ok');
      App.refresh();
    }
  });
}

/* ------------------------------ يومية عامل ------------------------------ */
function labourModal(po, D2) {
  const workers = D2.workers.filter(function (w) { return w.active !== false && w.kind !== 'piece'; });
  if (!workers.length) { UI.toast('ضيف عامل يومي أو شهري الأول', 'bad'); return; }
  const lineOpts = [{ value: '', label: 'على الأمر عمومًا' }].concat((po.lines || []).map(function (l) {
    return { value: l.id, label: l.productId };
  }));
  let body = UI.field({ label: 'العامل', name: 'workerId', required: true, options: workers.map(function (w) {
    return { value: w.id, label: w.name + ' — ' + ProdStore.kindLabel(w.kind) };
  }) });
  body += UI.fieldRow(
    { label: 'عدد الأيام / الساعات', name: 'days', type: 'number', step: 'any', min: 0, required: true },
    { label: 'الأجر', name: 'rate', type: 'number', step: 'any', min: 0, required: true }
  );
  body += UI.fieldRow(
    { label: 'الصنف', name: 'lineId', options: lineOpts },
    { label: 'التاريخ', name: 'date', type: 'date', value: U.today() }
  );
  body += UI.field({ label: 'ملاحظة', name: 'note' });

  const form = UI.formModal;
  form({
    title: 'يومية على ' + po.number, submit: 'تسجيل', body: body,
    onMount(f) {
      const w = f.querySelector('[name=workerId]');
      const rate = f.querySelector('[name=rate]');
      function fill() {
        const rec = D2.map.worker.get(w.value);
        if (!rec) return;
        rate.value = rec.kind === 'monthly' ? (rec.monthlySalary / 30).toFixed(2) : rec.dailyRate;
      }
      w.addEventListener('change', fill);
      fill();
    },
    async onSubmit(data) {
      await ProdStore.saveLabourLog({
        workerId: data.workerId, days: data.days, rate: data.rate,
        poId: po.id, lineId: data.lineId, date: data.date, note: data.note
      });
      UI.toast('اتسجلت اليومية', 'ok');
      App.refresh();
    }
  });
}
