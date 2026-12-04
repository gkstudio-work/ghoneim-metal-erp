'use strict';

/* =========================================================
   المرحلة الثانية — الأدوار والصلاحيات (على مستوى التطبيق)
   ملاحظة صريحة: التطبيق بيشتغل من غير سيرفر ومن غير تسجيل دخول،
   فالصلاحيات بتتنفّذ في المتصفح فقط — مش حماية حقيقية ضد حد عنده الجهاز.
   ========================================================= */

const ROLE_LABEL = { owner: 'مالك', manager: 'مدير', accountant: 'محاسب', supervisor: 'مشرف إنتاج' };

/* أرقام آمنة مع الاتجاه من اليمين لليسار */
function pairNum(a, b) {
  return '<span class="ltr">' + U.fmt(a) + ' / ' + U.fmt(b) + '</span>';
}
function signed(n) {
  const v = U.num(n);
  const sign = v < 0 ? '\u2212' : (v > 0 ? '+' : '');
  return '<span class="sgn">' + sign + U.fmt(Math.abs(v)) + '</span>';
}

const ROLE_PERMS = {
  owner: ['*'],
  manager: ['prod.view', 'prod.edit', 'prod.post', 'work.view', 'work.edit', 'payroll.view',
    'payroll.pay', 'payroll.approve', 'cost.view', 'fin.view', 'fin.edit', 'report.view'],
  accountant: ['prod.view', 'work.view', 'payroll.view', 'payroll.pay', 'cost.view',
    'fin.view', 'fin.edit', 'report.view'],
  supervisor: ['prod.view', 'prod.edit', 'prod.post', 'work.view', 'work.edit', 'report.view']
};

const PERM_LABEL = {
  'prod.view': 'متابعة الإنتاج',
  'prod.edit': 'إدارة أوامر الإنتاج',
  'prod.post': 'تسجيل حركة إنتاج',
  'work.view': 'متابعة العمال',
  'work.edit': 'إدارة العمال والتعيينات',
  'payroll.view': 'مشاهدة الرواتب والمستحقات',
  'payroll.pay': 'صرف مستحقات العمال',
  'payroll.approve': 'اعتماد الخصومات',
  'cost.view': 'مشاهدة التكاليف والأرباح',
  'fin.view': 'مشاهدة الخزنة',
  'fin.edit': 'تسجيل المصروفات والأصول',
  'report.view': 'التقارير',
  'admin': 'إدارة المستخدمين وسجل الحركة'
};

const Perm = (function () {
  let users = [];
  let cur = null;
  let ready = null;

  function ensure() {
    if (ready) return ready;
    ready = (async function () {
      users = await DB.all('users');
      if (!users.length) {
        const u = { id: DB.uid(), name: 'المالك', role: 'owner', createdAt: new Date().toISOString() };
        await DB.put('users', u);
        users = [u];
      }
      const curId = await DB.getMeta('currentUserId', '');
      cur = users.find(function (u) { return u.id === curId; }) ||
        users.find(function (u) { return u.role === 'owner'; }) || users[0];
      return cur;
    })();
    return ready;
  }

  function user() { return cur; }

  function can(perm) {
    if (!cur) return true;
    if (cur.role === 'owner') return true;
    const list = ROLE_PERMS[cur.role] || [];
    return list.indexOf('*') >= 0 || list.indexOf(perm) >= 0;
  }

  function require(perm) {
    if (!can(perm)) throw new Error('مالكش صلاحية: ' + (PERM_LABEL[perm] || perm));
  }

  async function list() { await ensure(); return users.slice(); }

  async function reload() {
    users = await DB.all('users');
    return users;
  }

  async function switchTo(id) {
    await ensure();
    const u = users.find(function (x) { return x.id === id; });
    if (!u) throw new Error('المستخدم غير موجود');
    cur = u;
    await DB.setMeta('currentUserId', id);
    await Audit.log('تبديل المستخدم', 'user', id, u.name + ' — ' + (ROLE_LABEL[u.role] || u.role));
  }

  async function saveUser(data, id) {
    await ensure();
    Perm.require('admin');
    if (!String(data.name || '').trim()) throw new Error('اكتب الاسم');
    if (!ROLE_PERMS[data.role]) throw new Error('الدور غير معروف');
    const now = new Date().toISOString();
    const existing = id ? users.find(function (u) { return u.id === id; }) : null;
    if (!existing && users.filter(function (u) { return u.role === 'owner'; }).length >= 1 && data.role !== 'owner') {
      /* مسموح: أكتر من مستخدم */
    }
    const rec = {
      id: id || DB.uid(), name: String(data.name).trim(), role: data.role,
      createdAt: existing ? existing.createdAt : now, updatedAt: now
    };
    if (existing && existing.role === 'owner' && data.role !== 'owner') {
      const owners = users.filter(function (u) { return u.role === 'owner'; });
      if (owners.length <= 1) throw new Error('لازم يفضل مالك واحد على الأقل');
    }
    await DB.put('users', rec);
    await reload();
    if (cur && cur.id === rec.id) cur = rec;
    await Audit.log(existing ? 'تعديل مستخدم' : 'إضافة مستخدم', 'user', rec.id, rec.name + ' — ' + ROLE_LABEL[rec.role]);
    return rec;
  }

  async function removeUser(id) {
    await ensure();
    Perm.require('admin');
    const u = users.find(function (x) { return x.id === id; });
    if (!u) throw new Error('المستخدم غير موجود');
    if (u.role === 'owner') throw new Error('مينفعش تحذف المالك');
    if (cur && cur.id === id) throw new Error('مينفعش تحذف المستخدم الحالي');
    await DB.del('users', id);
    await reload();
    await Audit.log('حذف مستخدم', 'user', id, u.name);
  }

  return { ensure, user, can, require, list, reload, switchTo, saveUser, removeUser };
})();

/* =========================================================
   Audit — سجل الحركة (بيتسجل مع كل عملية مهمة)
   ========================================================= */
const Audit = (function () {
  async function log(action, entity, entityId, details) {
    const u = Perm.user();
    const rec = {
      id: DB.uid(),
      ts: new Date().toISOString(),
      userId: u ? u.id : '',
      userName: u ? u.name : '',
      role: u ? u.role : '',
      action: action || '',
      entity: entity || '',
      entityId: entityId || '',
      details: details || ''
    };
    try { await DB.put('audit', rec); } catch (e) { /* السجل مايوقفش العمل */ }
    return rec;
  }

  async function list(limit) {
    const rows = await DB.all('audit');
    rows.sort(function (a, b) { return a.ts < b.ts ? 1 : -1; });
    return limit ? rows.slice(0, limit) : rows;
  }

  return { log, list };
})();

/* =========================================================
   P2 — موديل المرحلة الثانية (الإنتاج، العمالة، التكاليف)
   ========================================================= */
const P2 = (function () {
  let cache = null;

  const STORES = ['stages', 'workers', 'routes', 'productionOrders', 'prodEntries', 'assignments',
    'labourLogs', 'consumables', 'consumableMoves', 'consumption', 'expenses', 'assets',
    'adjustments', 'payroll'];

  async function load(force) {
    if (cache && !force) return cache;
    const rows = await Promise.all(STORES.map(function (s) { return DB.all(s); }));
    const D = {};
    STORES.forEach(function (s, i) { D[s] = rows[i]; });
    const byName = function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ar'); };
    D.stages.sort(function (a, b) { return (U.num(a.seq) - U.num(b.seq)) || byName(a, b); });
    D.workers.sort(byName);
    D.consumables.sort(byName);
    D.map = {
      stage: Model.byId(D.stages),
      worker: Model.byId(D.workers),
      po: Model.byId(D.productionOrders),
      consumable: Model.byId(D.consumables),
      route: new Map(D.routes.map(function (r) { return [r.productId, r.stages || []]; }))
    };
    cache = D;
    return D;
  }

  function invalidate() { cache = null; }

  function stageName(D2, id) {
    const s = D2.map.stage.get(id);
    return s ? s.name : '—';
  }

  function routeFor(D2, productId) {
    return (D2.map.route.get(productId) || []).slice();
  }

  /* ---------- تقدم أمر الإنتاج ---------- */
  function entriesOf(D2, lineId, stageId) {
    return D2.prodEntries.filter(function (e) {
      return e.lineId === lineId && (!stageId || e.stageId === stageId);
    });
  }

  function lineProgress(D2, line) {
    const route = line.route || [];
    return route.map(function (stageId) {
      const rows = entriesOf(D2, line.id, stageId);
      const entered = rows.reduce(function (s, e) { return s + U.num(e.qtyIn); }, 0);
      const accepted = rows.reduce(function (s, e) { return s + U.num(e.qtyAccepted); }, 0);
      const rejected = rows.reduce(function (s, e) { return s + U.num(e.qtyRejected); }, 0);
      return {
        stageId: stageId, name: stageName(D2, stageId),
        entered: entered, accepted: accepted, rejected: rejected,
        inProcess: Math.max(0, entered - accepted - rejected),
        entries: rows.length
      };
    });
  }

  function lineSummary(D2, line) {
    const prog = lineProgress(D2, line);
    const planned = U.num(line.qty);
    const last = prog.length ? prog[prog.length - 1] : null;
    const accepted = last ? last.accepted : 0;
    const rejected = prog.reduce(function (s, p) { return s + p.rejected; }, 0);
    const enteredFirst = prog.length ? prog[0].entered : 0;
    return {
      planned: planned, progress: prog,
      accepted: accepted, rejected: rejected,
      remaining: Math.max(0, planned - accepted),
      notStarted: Math.max(0, planned - enteredFirst),
      inProcess: Math.max(0, enteredFirst - accepted - rejected),
      pct: planned > 0 ? Math.min(100, Math.round((accepted / planned) * 100)) : 0,
      done: planned > 0 && accepted >= planned - 0.0001
    };
  }

  /* الكمية المتاحة لدخول مرحلة معينة */
  function availableFor(D2, line, idx) {
    const prog = lineProgress(D2, line);
    if (!prog.length) return 0;
    if (idx === 0) return Math.max(0, U.num(line.qty) - prog[0].entered);
    if (idx >= prog.length) return 0;
    return Math.max(0, prog[idx - 1].accepted - prog[idx].entered);
  }

  /* ---------- العمالة ---------- */
  function acceptedByAssignment(D2) {
    const m = new Map();
    D2.prodEntries.forEach(function (e) {
      if (!e.assignmentId) return;
      m.set(e.assignmentId, (m.get(e.assignmentId) || 0) + U.num(e.qtyAccepted));
    });
    return m;
  }

  function rejectedByAssignment(D2) {
    const m = new Map();
    D2.prodEntries.forEach(function (e) {
      if (!e.assignmentId) return;
      m.set(e.assignmentId, (m.get(e.assignmentId) || 0) + U.num(e.qtyRejected));
    });
    return m;
  }

  function assignmentStats(D2, a) {
    const acc = acceptedByAssignment(D2).get(a.id) || 0;
    const rej = rejectedByAssignment(D2).get(a.id) || 0;
    const rate = U.num(a.ratePerUnit);
    const base = acc * rate;
    let bonus = 0, ded = 0;
    D2.adjustments.forEach(function (adj) {
      if (adj.assignmentId !== a.id) return;
      if (adj.kind === 'bonus') bonus += U.num(adj.amount); else ded += U.num(adj.amount);
    });
    return {
      accepted: acc, rejected: rej, rate: rate, base: base,
      bonus: bonus, deduction: ded, earned: base + bonus - ded,
      remainingQty: Math.max(0, U.num(a.qtyAssigned) - acc - rej)
    };
  }

  function workerPiece(D2, workerId) {
    let total = 0;
    D2.assignments.forEach(function (a) {
      if (a.workerId !== workerId) return;
      total += assignmentStats(D2, a).base;
    });
    return total;
  }

  function workerTime(D2, workerId) {
    return D2.labourLogs.filter(function (l) { return l.workerId === workerId; })
      .reduce(function (s, l) { return s + U.num(l.days) * U.num(l.rate); }, 0);
  }

  function workerAdjust(D2, workerId) {
    let bonus = 0, deduction = 0;
    D2.adjustments.forEach(function (a) {
      if (a.workerId !== workerId) return;
      if (a.kind === 'bonus') bonus += U.num(a.amount); else deduction += U.num(a.amount);
    });
    return { bonus: bonus, deduction: deduction };
  }

  function workerPayroll(D2, workerId) {
    return D2.payroll.filter(function (p) { return p.workerId === workerId; })
      .reduce(function (s, p) { return s + U.num(p.net); }, 0);
  }

  function workerPaid(D1, workerId) {
    return D1.payments.filter(function (p) {
      return p.type === 'payment' && p.partyType === 'worker' && p.partyId === workerId;
    }).reduce(function (s, p) { return s + U.num(p.amount); }, 0);
  }

  function workerAccount(D1, D2, workerId) {
    const piece = workerPiece(D2, workerId);
    const time = workerTime(D2, workerId);
    const pay = workerPayroll(D2, workerId);
    const adj = workerAdjust(D2, workerId);
    const earned = piece + time + pay + adj.bonus;
    const paid = workerPaid(D1, workerId);
    return {
      piece: piece, time: time, payroll: pay, bonus: adj.bonus, deduction: adj.deduction,
      earned: earned, net: earned - adj.deduction, paid: paid,
      due: earned - adj.deduction - paid
    };
  }

  /* ---------- التكاليف ---------- */
  function lineCost(D1, D2, po, line) {
    let material = 0;
    D1.stockMoves.forEach(function (m) {
      if (m.refType === 'production' && m.kind === 'material' && m.lineId === line.id) {
        material += Math.abs(U.num(m.qty)) * U.num(m.unitCost);
      }
    });
    const accMap = acceptedByAssignment(D2);
    let piece = 0;
    D2.assignments.forEach(function (a) {
      if (a.lineId !== line.id) return;
      piece += (accMap.get(a.id) || 0) * U.num(a.ratePerUnit);
    });
    let time = 0;
    D2.labourLogs.forEach(function (l) {
      if (l.lineId === line.id) time += U.num(l.days) * U.num(l.rate);
    });
    let bonus = 0, deduction = 0;
    D2.adjustments.forEach(function (a) {
      if (a.lineId !== line.id) return;
      if (a.kind === 'bonus') bonus += U.num(a.amount); else deduction += U.num(a.amount);
    });
    let consumables = 0;
    D2.consumption.forEach(function (c) {
      if (c.lineId === line.id) consumables += U.num(c.qty) * U.num(c.unitCost);
    });
    let direct = 0;
    D2.expenses.forEach(function (e) {
      if (e.poId === po.id && e.lineId === line.id) direct += U.num(e.amount);
    });
    const labour = piece + time + bonus - deduction;
    const base = material + labour + consumables + direct;
    const pct = U.num(po.overheadPct);
    const overhead = base * pct / 100;
    const sum = lineSummary(D2, line);
    const total = base + overhead;
    return {
      material: material, labour: labour, piece: piece, time: time,
      bonus: bonus, deduction: deduction,
      consumables: consumables, direct: direct,
      base: base, overhead: overhead, total: total,
      accepted: sum.accepted, rejected: sum.rejected,
      unit: sum.accepted > 0 ? total / sum.accepted : 0,
      wasteValue: (sum.accepted + sum.rejected) > 0
        ? total * (sum.rejected / (sum.accepted + sum.rejected)) : 0
    };
  }

  function poExpenses(D2, po) {
    return D2.expenses.filter(function (e) { return e.poId === po.id && !e.lineId; })
      .reduce(function (s, e) { return s + U.num(e.amount); }, 0);
  }

  function poSummary(D1, D2, po) {
    const lines = (po.lines || []).map(function (line) {
      return { line: line, sum: lineSummary(D2, line), cost: lineCost(D1, D2, po, line) };
    });
    const poDirect = poExpenses(D2, po);
    const direct = lines.reduce(function (s, x) { return s + x.cost.total; }, 0) + poDirect;
    const material = lines.reduce(function (s, x) { return s + x.cost.material; }, 0);
    const labour = lines.reduce(function (s, x) { return s + x.cost.labour; }, 0);
    const consumables = lines.reduce(function (s, x) { return s + x.cost.consumables; }, 0);
    const overhead = lines.reduce(function (s, x) { return s + x.cost.overhead; }, 0) + poDirect * U.num(po.overheadPct) / 100;
    const total = direct + poDirect * U.num(po.overheadPct) / 100;
    const planned = lines.reduce(function (s, x) { return s + x.sum.planned; }, 0);
    const accepted = lines.reduce(function (s, x) { return s + x.sum.accepted; }, 0);
    const rejected = lines.reduce(function (s, x) { return s + x.sum.rejected; }, 0);
    const est = lines.reduce(function (s, x) {
      const e = x.line.est || {};
      return s + (U.num(e.mat) + U.num(e.lab) + U.num(e.con) + U.num(e.oth)) * U.num(x.line.qty);
    }, 0);
    const estTotal = est * (1 + U.num(po.overheadPct) / 100);
    return {
      lines: lines, direct: direct, material: material, labour: labour,
      consumables: consumables, overhead: overhead, total: total,
      poDirect: poDirect, planned: planned, accepted: accepted, rejected: rejected,
      unit: accepted > 0 ? total / accepted : 0,
      est: estTotal, variance: total - estTotal,
      pct: planned > 0 ? Math.min(100, Math.round((accepted / planned) * 100)) : 0,
      open: Math.max(0, planned - accepted)
    };
  }

  /* العمل تحت التشغيل — كمية وقيمة (سجل محسوب، مش مخزن) */
  function wip(D1, D2) {
    let qty = 0, value = 0;
    D2.productionOrders.forEach(function (po) {
      if (po.status === 'cancelled') return;
      (po.lines || []).forEach(function (line) {
        const s = lineSummary(D2, line);
        if (s.inProcess > 0) {
          const c = lineCost(D1, D2, po, line);
          const handled = s.accepted + s.rejected + s.inProcess;
          const unit = handled > 0 ? c.total / handled : 0;
          qty += s.inProcess;
          value += s.inProcess * unit;
        }
      });
    });
    return { qty: qty, value: value };
  }

  function delayed(D2) {
    const today = U.today();
    return D2.productionOrders.filter(function (po) {
      if (po.status === 'done' || po.status === 'cancelled') return false;
      if (!po.dueDate) return false;
      if (po.dueDate >= today) return false;
      return (po.lines || []).some(function (l) { return !lineSummary(D2, l).done; });
    });
  }

  return {
    load, invalidate, STORES, stageName, routeFor,
    lineProgress, lineSummary, availableFor, entriesOf,
    acceptedByAssignment, rejectedByAssignment, assignmentStats,
    workerPiece, workerTime, workerAdjust, workerPayroll, workerPaid, workerAccount,
    lineCost, poSummary, poExpenses, wip, delayed
  };
})();

/* =========================================================
   ProdStore — كل عمليات الحفظ للمرحلة الثانية
   ========================================================= */
const ProdStore = (function () {

  /* ---------- المراحل ---------- */
  async function saveStage(data, id) {
    Perm.require('prod.edit');
    if (!String(data.name || '').trim()) throw new Error('اكتب اسم المرحلة');
    const existing = id ? await DB.get('stages', id) : null;
    const rec = {
      id: id || DB.uid(),
      name: String(data.name).trim(),
      kind: data.kind || 'other',
      seq: U.num(data.seq),
      active: data.active !== false,
      note: data.note || '',
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await DB.put('stages', rec);
    P2.invalidate();
    await Audit.log(existing ? 'تعديل مرحلة' : 'إضافة مرحلة', 'stage', rec.id, rec.name);
    return rec;
  }

  async function saveRoute(productId, stageIds) {
    Perm.require('prod.edit');
    if (!productId) throw new Error('اختر المنتج');
    const rec = {
      id: productId, productId: productId,
      stages: (stageIds || []).slice(),
      updatedAt: new Date().toISOString()
    };
    await DB.put('routes', rec);
    P2.invalidate();
    await Audit.log('تعديل خط إنتاج منتج', 'route', productId, (stageIds || []).length + ' مرحلة');
    return rec;
  }

  /* ---------- العمال ---------- */
  async function saveWorker(data, id) {
    Perm.require('work.edit');
    if (!String(data.name || '').trim()) throw new Error('اكتب اسم العامل');
    const existing = id ? await DB.get('workers', id) : null;
    const rec = {
      id: id || DB.uid(),
      name: String(data.name).trim(),
      phone: data.phone || '',
      kind: data.kind || 'piece',
      monthlySalary: U.num(data.monthlySalary),
      dailyRate: U.num(data.dailyRate),
      active: data.active !== false,
      note: data.note || '',
      createdAt: existing ? existing.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (rec.kind === 'monthly' && !(rec.monthlySalary > 0)) throw new Error('اكتب الراتب الشهري');
    if (rec.kind === 'daily' && !(rec.dailyRate > 0)) throw new Error('اكتب أجر اليوم');
    await DB.put('workers', rec);
    P2.invalidate();
    await Audit.log(existing ? 'تعديل عامل' : 'إضافة عامل', 'worker', rec.id, rec.name + ' — ' + kindLabel(rec.kind));
    return rec;
  }

  function kindLabel(k) {
    if (k === 'monthly') return 'شهري';
    if (k === 'daily') return 'يومي';
    return 'بالمقطوعية';
  }

  /* ---------- أمر إنتاج ---------- */
  async function saveProductionOrder(data, id) {
    Perm.require('prod.edit');
    const D2 = await P2.load(true);
    const lines = (data.lines || []).filter(function (l) { return l.productId && U.num(l.qty) > 0; });
    if (!lines.length) throw new Error('أضف صنف واحد على الأقل بكمية');
    if (!data.materialWarehouseId) throw new Error('اختر مخزن المواد');
    if (!data.finishedWarehouseId) throw new Error('اختر مخزن المنتج التام');

    const old = id ? await DB.get('productionOrders', id) : null;
    if (old) {
      const hasEntries = D2.prodEntries.some(function (e) { return e.poId === id; });
      if (hasEntries) throw new Error('الأمر اتحرّك في الإنتاج — مينفعش يتعدل');
      if (old.status === 'cancelled') throw new Error('الأمر ملغي');
    }

    const number = old ? old.number : await DB.nextNumber('production', 'PO');
    const rec = {
      id: id || DB.uid(),
      number: number,
      type: data.type === 'customer' ? 'customer' : 'stock',
      orderId: data.orderId || '',
      customerId: data.customerId || '',
      date: data.date || U.today(),
      dueDate: data.dueDate || '',
      materialWarehouseId: data.materialWarehouseId,
      finishedWarehouseId: data.finishedWarehouseId,
      overheadPct: U.num(data.overheadPct),
      status: old ? old.status : 'open',
      notes: data.notes || '',
      lines: lines.map(function (l) {
        const route = (l.route && l.route.length) ? l.route.slice() : P2.routeFor(D2, l.productId);
        return {
          id: l.id || DB.uid(),
          productId: l.productId,
          qty: U.num(l.qty),
          route: route,
          materials: (l.materials || []).filter(function (m) { return m.productId && U.num(m.qtyPerUnit) > 0; })
            .map(function (m) { return { productId: m.productId, qtyPerUnit: U.num(m.qtyPerUnit), note: m.note || '' }; }),
          est: {
            mat: U.num(l.est && l.est.mat),
            lab: U.num(l.est && l.est.lab),
            con: U.num(l.est && l.est.con),
            oth: U.num(l.est && l.est.oth)
          }
        };
      }),
      createdAt: old ? old.createdAt : new Date().toISOString(),
      createdBy: old ? old.createdBy : (Perm.user() ? Perm.user().name : ''),
      updatedAt: new Date().toISOString()
    };
    await DB.put('productionOrders', rec);
    P2.invalidate();
    await Audit.log(old ? 'تعديل أمر إنتاج' : 'إنشاء أمر إنتاج', 'productionOrder', rec.id,
      rec.number + ' — ' + rec.lines.length + ' صنف');
    return rec;
  }

  async function setProductionStatus(id, status) {
    Perm.require('prod.edit');
    const D2 = await P2.load(true);
    const po = await DB.get('productionOrders', id);
    if (!po) throw new Error('الأمر غير موجود');
    if (status === 'cancelled') {
      if (D2.prodEntries.some(function (e) { return e.poId === id; })) {
        throw new Error('فيه حركات إنتاج على الأمر — مينفعش يتلغي');
      }
    }
    po.status = status;
    po.updatedAt = new Date().toISOString();
    await DB.put('productionOrders', po);
    P2.invalidate();
    await Audit.log('تغيير حالة أمر إنتاج', 'productionOrder', id, po.number + ' → ' + status);
    return po;
  }

  /* ---------- حركة إنتاج (القلب) ---------- */
  async function postStageEntry(p) {
    Perm.require('prod.post');
    const D1 = await Model.load(true);
    const D2 = await P2.load(true);

    const po = D2.map.po.get(p.poId);
    if (!po) throw new Error('أمر الإنتاج غير موجود');
    if (po.status === 'cancelled') throw new Error('الأمر ملغي');
    const line = (po.lines || []).find(function (l) { return l.id === p.lineId; });
    if (!line) throw new Error('الصنف مش في الأمر');
    const route = line.route || [];
    const idx = route.indexOf(p.stageId);
    if (idx < 0) throw new Error('المرحلة مش ضمن خط إنتاج الصنف');
    if (!po.materialWarehouseId) throw new Error('الأمر مفيهوش مخزن مواد');

    const qtyIn = U.num(p.qtyIn);
    const accepted = U.num(p.qtyAccepted);
    const rejected = U.num(p.qtyRejected);
    if (qtyIn < 0) throw new Error('الكمية الداخلة مينفعش تكون سالبة');
    if (accepted < 0 || rejected < 0) throw new Error('الكميات لازم تكون موجبة');
    if (qtyIn > 0 && accepted + rejected > qtyIn + 0.0001) throw new Error('المقبول + المرفوض أكبر من الكمية الداخلة');

    const avail = P2.availableFor(D2, line, idx);
    const progRow0 = P2.lineProgress(D2, line)[idx] || { inProcess: 0 };
    const inProc = U.num(progRow0.inProcess);
    if (qtyIn > avail + 0.0001) {
      throw new Error('الكمية المتاحة لدخول مرحلة «' + P2.stageName(D2, p.stageId) + '» ' + U.fmt(avail) + ' بس');
    }
    /* تقفيل كمية تحت التشغيل بدون إدخال جديد */
    if (qtyIn === 0) {
      if (!(accepted + rejected > 0)) throw new Error('اكتب الكمية الداخلة، أو المقبول/المرفوض');
      if (accepted + rejected > inProc + 0.0001) {
        throw new Error('المقبول + المرفوض أكبر من الكمية تحت التشغيل في المرحلة (' + U.fmt(inProc) + ')');
      }
    }

    let assignment = null;
    if (p.assignmentId) {
      assignment = D2.assignments.find(function (a) { return a.id === p.assignmentId; });
      if (!assignment) throw new Error('التعيين غير موجود');
      if (assignment.lineId !== line.id) throw new Error('التعيين مش على نفس الصنف');
    }

    const entryId = DB.uid();
    const date = p.date || U.today();
    const entry = {
      id: entryId, date: date, poId: po.id, lineId: line.id, productId: line.productId,
      stageId: p.stageId, qtyIn: qtyIn, qtyAccepted: accepted, qtyRejected: rejected,
      workerId: p.workerId || (assignment ? assignment.workerId : ''),
      assignmentId: p.assignmentId || '',
      note: p.note || '',
      createdAt: new Date().toISOString(),
      createdBy: Perm.user() ? Perm.user().name : ''
    };

    const moves = [];

    /* صرف المواد الخام تلقائيًا مع أول مرحلة — بالكمية الداخلة */
    if (idx === 0) {
      (line.materials || []).forEach(function (mat) {
        const need = U.num(mat.qtyPerUnit) * qtyIn;
        if (!(need > 0)) return;
        const stock = Model.stockOf(D1, mat.productId, po.materialWarehouseId);
        if (need > stock + 0.0001) {
          const pr = D1.maps.product.get(mat.productId);
          throw new Error('المتاح من «' + (pr ? pr.name : 'مادة') + '» ' + U.fmt(stock) +
            ' بس والمطلوب ' + U.fmt(need) + ' — اعمل استلام مخزون الأول');
        }
        moves.push({
          id: DB.uid(), date: date, createdAt: new Date().toISOString(),
          type: 'out', productId: mat.productId, warehouseId: po.materialWarehouseId,
          qty: -need, unitCost: Model.costOf(D1, mat.productId),
          refType: 'production', refId: entryId, poId: po.id, lineId: line.id,
          stageId: p.stageId, kind: 'material',
          note: 'صرف مواد — ' + po.number
        });
      });
    }

    /* استلام المنتج التام مع آخر مرحلة */
    if (idx === route.length - 1 && accepted > 0) {
      const before = P2.lineCost(D1, D2, po, line);
      const newMaterial = moves.reduce(function (s, m) { return s + Math.abs(U.num(m.qty)) * U.num(m.unitCost); }, 0);
      const newLabour = assignment ? accepted * U.num(assignment.ratePerUnit) : 0;
      const totalBefore = before.total + newMaterial + newLabour;
      const accBefore = before.accepted;
      const unitCost = (accBefore + accepted) > 0 ? totalBefore / (accBefore + accepted) : 0;
      moves.push({
        id: DB.uid(), date: date, createdAt: new Date().toISOString(),
        type: 'in', productId: line.productId, warehouseId: po.finishedWarehouseId,
        qty: accepted, unitCost: Math.round(unitCost * 10000) / 10000,
        refType: 'production', refId: entryId, poId: po.id, lineId: line.id,
        stageId: p.stageId, kind: 'finished',
        note: 'استلام إنتاج — ' + po.number + ' (' + P2.stageName(D2, p.stageId) + ')'
      });
    }

    await DB.transaction(['prodEntries', 'stockMoves', 'productionOrders'], 'readwrite', async function (tx) {
      await DB.txPut(tx, 'prodEntries', entry);
      for (const mv of moves) await DB.txPut(tx, 'stockMoves', mv);
      const allEntries = D2.prodEntries.concat([entry]);
      const allDone = (po.lines || []).every(function (l) {
        const last = (l.route || [])[(l.route || []).length - 1];
        const acc = allEntries.filter(function (e) { return e.lineId === l.id && e.stageId === last; })
          .reduce(function (s, e) { return s + U.num(e.qtyAccepted); }, 0);
        return acc >= U.num(l.qty) - 0.0001;
      });
      po.status = allDone ? 'done' : 'in_progress';
      po.updatedAt = new Date().toISOString();
      await DB.txPut(tx, 'productionOrders', po);
    });

    Model.invalidate();
    P2.invalidate();
    await Audit.log('حركة إنتاج', 'prodEntry', entryId,
      po.number + ' · ' + P2.stageName(D2, p.stageId) + ' · داخل ' + U.fmt(qtyIn) +
      ' · مقبول ' + U.fmt(accepted) + ' · مرفوض ' + U.fmt(rejected));
    return { entry: entry, moves: moves };
  }

  /* ---------- التعيينات (المقطوعية) ---------- */
  async function saveAssignment(data) {
    Perm.require('work.edit');
    const D2 = await P2.load(true);
    const po = D2.map.po.get(data.poId);
    if (!po) throw new Error('أمر الإنتاج غير موجود');
    const line = (po.lines || []).find(function (l) { return l.id === data.lineId; });
    if (!line) throw new Error('الصنف مش في الأمر');
    if (!data.workerId) throw new Error('اختر العامل');
    if (!data.stageId) throw new Error('اختر المرحلة');
    if (!(U.num(data.qtyAssigned) > 0)) throw new Error('اكتب الكمية المطلوبة');
    if (!(U.num(data.ratePerUnit) > 0)) throw new Error('اكتب سعر الوحدة');
    const rec = {
      id: DB.uid(), date: data.date || U.today(), poId: po.id, lineId: line.id,
      productId: line.productId, stageId: data.stageId, workerId: data.workerId,
      qtyAssigned: U.num(data.qtyAssigned), ratePerUnit: U.num(data.ratePerUnit),
      note: data.note || '', createdAt: new Date().toISOString(),
      createdBy: Perm.user() ? Perm.user().name : ''
    };
    await DB.put('assignments', rec);
    P2.invalidate();
    await Audit.log('تعيين عامل', 'assignment', rec.id,
      po.number + ' · ' + P2.stageName(D2, data.stageId) + ' · ' + U.fmt(rec.qtyAssigned) + ' × ' + U.fmt(rec.ratePerUnit));
    return rec;
  }

  async function updateAssignmentRate(id, rate, reason) {
    Perm.require('work.edit');
    const a = await DB.get('assignments', id);
    if (!a) throw new Error('التعيين غير موجود');
    if (!(U.num(rate) > 0)) throw new Error('السعر لازم يكون أكبر من صفر');
    const old = U.num(a.ratePerUnit);
    a.ratePerUnit = U.num(rate);
    a.rateHistory = (a.rateHistory || []).concat([{ at: new Date().toISOString(), from: old, to: a.ratePerUnit, reason: reason || '', by: Perm.user() ? Perm.user().name : '' }]);
    a.updatedAt = new Date().toISOString();
    await DB.put('assignments', a);
    P2.invalidate();
    await Audit.log('تعديل سعر تعيين', 'assignment', id, U.fmt(old) + ' → ' + U.fmt(a.ratePerUnit) + (reason ? ' · ' + reason : ''));
    return a;
  }

  /* ---------- الخصومات والإضافات (بموافقة صريحة) ---------- */
  async function saveAdjustment(data) {
    Perm.require('payroll.approve');
    const D2 = await P2.load(true);
    const amount = U.num(data.amount);
    if (!(amount > 0)) throw new Error('المبلغ لازم يكون أكبر من صفر');
    if (!data.workerId) throw new Error('اختر العامل');
    if (data.kind === 'deduction' && !String(data.reason || '').trim()) {
      throw new Error('الخصم لازم يكون ليه سبب مكتوب');
    }
    if (!data.approved) throw new Error('الخصم أو الإضافة محتاج موافقة صريحة (علّم على الاعتماد)');
    let lineId = '', poId = '', assignmentId = data.assignmentId || '';
    if (assignmentId) {
      const a = D2.assignments.find(function (x) { return x.id === assignmentId; });
      if (a) { lineId = a.lineId; poId = a.poId; }
    }
    const rec = {
      id: DB.uid(), date: data.date || U.today(), workerId: data.workerId,
      assignmentId: assignmentId, poId: poId, lineId: lineId,
      kind: data.kind === 'bonus' ? 'bonus' : 'deduction',
      amount: amount, reason: String(data.reason || '').trim(),
      approvedBy: Perm.user() ? Perm.user().name : '', approvedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };
    await DB.put('adjustments', rec);
    P2.invalidate();
    await Audit.log(rec.kind === 'bonus' ? 'اعتماد إضافة لعامل' : 'اعتماد خصم من عامل',
      'adjustment', rec.id, U.fmt(amount) + ' · ' + rec.reason);
    return rec;
  }

  /* ---------- ساعات/أيام العمل ---------- */
  async function saveLabourLog(data) {
    Perm.require('work.edit');
    const D2 = await P2.load(true);
    if (!data.workerId) throw new Error('اختر العامل');
    if (!(U.num(data.days) > 0)) throw new Error('اكتب عدد الأيام أو الساعات');
    if (!(U.num(data.rate) > 0)) throw new Error('اكتب الأجر');
    let lineId = '', poId = data.poId || '';
    if (data.lineId) {
      const po = D2.map.po.get(poId);
      if (po && (po.lines || []).some(function (l) { return l.id === data.lineId; })) lineId = data.lineId;
    }
    const rec = {
      id: DB.uid(), date: data.date || U.today(), workerId: data.workerId,
      poId: poId, lineId: lineId, stageId: data.stageId || '',
      days: U.num(data.days), rate: U.num(data.rate), note: data.note || '',
      createdAt: new Date().toISOString(), createdBy: Perm.user() ? Perm.user().name : ''
    };
    await DB.put('labourLogs', rec);
    P2.invalidate();
    await Audit.log('تسجيل عمل', 'labourLog', rec.id, U.fmt(rec.days) + ' × ' + U.fmt(rec.rate));
    return rec;
  }

  /* ---------- الرواتب ---------- */
  async function accrueSalary(workerId, period) {
    Perm.require('payroll.view');
    const D2 = await P2.load(true);
    const w = D2.map.worker.get(workerId);
    if (!w) throw new Error('العامل غير موجود');
    if (w.kind !== 'monthly') throw new Error('الراتب الشهري للعاملين بالشهر بس');
    const exists = D2.payroll.find(function (p) { return p.workerId === workerId && p.period === period; });
    if (exists) throw new Error('الراتب مستحق بالفعل لشهر ' + U.monthLabel(period));
    const base = U.num(w.monthlySalary);
    const rec = {
      id: DB.uid(), workerId: workerId, period: period, base: base,
      bonus: 0, deduction: 0, net: base, note: '',
      createdAt: new Date().toISOString(), createdBy: Perm.user() ? Perm.user().name : ''
    };
    await DB.put('payroll', rec);
    P2.invalidate();
    await Audit.log('استحقاق راتب', 'payroll', rec.id, w.name + ' — ' + U.monthLabel(period) + ' — ' + U.fmt(base));
    return rec;
  }

  /* ---------- دفع للعامل (قبض/صرف فعلي من الخزنة) ---------- */
  async function payWorker(data) {
    Perm.require('payroll.pay');
    const D1 = await Model.load(true);
    const D2 = await P2.load(true);
    const w = D2.map.worker.get(data.workerId);
    if (!w) throw new Error('العامل غير موجود');
    const amount = U.num(data.amount);
    if (!(amount > 0)) throw new Error('المبلغ لازم يكون أكبر من صفر');
    if (!data.accountId) throw new Error('اختر الخزنة أو البنك');
    const acc = D1.maps.account.get(data.accountId);
    if (!acc) throw new Error('الحساب غير موجود');
    const balance = Model.accountBalance(D1, data.accountId);
    if (amount > balance + 0.0001) {
      throw new Error('رصيد ' + acc.name + ' ' + U.money(balance) + ' بس — مينفعش يصرف أكتر');
    }
    const kind = data.kind || 'payment';
    const prefix = kind === 'advance' ? 'ADV' : 'WPY';
    const number = await DB.nextNumber('payment' + (kind === 'advance' ? 'A' : 'W'), prefix);
    const rec = {
      id: DB.uid(), number: number, type: 'payment',
      partyType: 'worker', partyId: w.id, partyName: w.name,
      amount: amount, date: data.date || U.today(),
      accountId: data.accountId, method: data.method || 'cash',
      note: data.note || (kind === 'advance' ? 'سلفة' : kind === 'settlement' ? 'تصفية حساب' : 'دفعة مستحقات'),
      wkind: kind, period: data.period || '',
      createdAt: new Date().toISOString(), createdBy: Perm.user() ? Perm.user().name : ''
    };
    await DB.put('payments', rec);
    Model.invalidate();
    P2.invalidate();
    await Audit.log(kind === 'advance' ? 'سلفة لعامل' : 'دفعة لعامل', 'payment', rec.id,
      w.name + ' — ' + U.fmt(amount) + ' من ' + acc.name);
    return rec;
  }

  /* ---------- المستهلكات ---------- */
  async function saveConsumable(data, id) {
    Perm.require('fin.edit');
    if (!String(data.name || '').trim()) throw new Error('اكتب اسم المستهلك');
    const existing = id ? await DB.get('consumables', id) : null;
    const rec = {
      id: id || DB.uid(), name: String(data.name).trim(), unit: data.unit || 'قطعة',
      note: data.note || '',
      createdAt: existing ? existing.createdAt : new Date().toISOString()
    };
    await DB.put('consumables', rec);
    P2.invalidate();
    await Audit.log(existing ? 'تعديل مستهلك' : 'إضافة مستهلك', 'consumable', rec.id, rec.name);
    return rec;
  }

  function consumableStock(D2, id) {
    return D2.consumableMoves.filter(function (m) { return m.consumableId === id; })
      .reduce(function (s, m) { return s + U.num(m.qty); }, 0);
  }

  function consumableCost(D2, id) {
    const moves = D2.consumableMoves.filter(function (m) { return m.consumableId === id && U.num(m.qty) > 0; });
    let q = 0, v = 0;
    moves.forEach(function (m) { q += U.num(m.qty); v += U.num(m.qty) * U.num(m.unitCost); });
    return q > 0 ? v / q : 0;
  }

  async function buyConsumable(data) {
    Perm.require('fin.edit');
    const D2 = await P2.load(true);
    const c = D2.map.consumable.get(data.consumableId);
    if (!c) throw new Error('المستهلك غير موجود');
    const qty = U.num(data.qty);
    if (!(qty > 0)) throw new Error('الكمية لازم تكون أكبر من صفر');
    if (!(U.num(data.unitCost) > 0)) throw new Error('اكتب سعر الوحدة');
    const rec = {
      id: DB.uid(), date: data.date || U.today(), consumableId: c.id,
      qty: qty, unitCost: U.num(data.unitCost), refType: 'purchase', refId: '',
      note: data.note || '', createdAt: new Date().toISOString()
    };
    await DB.put('consumableMoves', rec);
    P2.invalidate();
    await Audit.log('شراء مستهلك', 'consumableMove', rec.id, c.name + ' — ' + U.fmt(qty) + ' × ' + U.fmt(rec.unitCost));
    return rec;
  }

  async function consume(data) {
    Perm.require('prod.post');
    const D2 = await P2.load(true);
    const c = D2.map.consumable.get(data.consumableId);
    if (!c) throw new Error('المستهلك غير موجود');
    const qty = U.num(data.qty);
    if (!(qty > 0)) throw new Error('الكمية لازم تكون أكبر من صفر');
    const stock = consumableStock(D2, c.id);
    if (qty > stock + 0.0001) throw new Error('المتاح من ' + c.name + ' ' + U.fmt(stock) + ' ' + (c.unit || '') + ' بس');
    const po = data.poId ? D2.map.po.get(data.poId) : null;
    if (!po) throw new Error('اختر أمر الإنتاج');
    let lineId = '';
    if (data.lineId) {
      if (!(po.lines || []).some(function (l) { return l.id === data.lineId; })) throw new Error('الصنف مش في الأمر');
      lineId = data.lineId;
    }
    const unitCost = consumableCost(D2, c.id);
    const rec = {
      id: DB.uid(), date: data.date || U.today(), poId: po.id, lineId: lineId,
      stageId: data.stageId || '', consumableId: c.id, qty: qty, unitCost: unitCost,
      note: data.note || '', createdAt: new Date().toISOString(),
      createdBy: Perm.user() ? Perm.user().name : ''
    };
    const move = {
      id: DB.uid(), date: rec.date, consumableId: c.id, qty: -qty, unitCost: unitCost,
      refType: 'consumption', refId: rec.id, note: po.number,
      createdAt: new Date().toISOString()
    };
    await DB.transaction(['consumption', 'consumableMoves'], 'readwrite', async function (tx) {
      await DB.txPut(tx, 'consumption', rec);
      await DB.txPut(tx, 'consumableMoves', move);
    });
    P2.invalidate();
    await Audit.log('استهلاك مستهلك', 'consumption', rec.id,
      c.name + ' — ' + U.fmt(qty) + ' على ' + po.number + ' (' + U.money(qty * unitCost) + ')');
    return rec;
  }

  /* ---------- المصروفات التشغيلية ---------- */
  async function saveExpense(data) {
    Perm.require('fin.edit');
    const D1 = await Model.load(true);
    const amount = U.num(data.amount);
    if (!(amount > 0)) throw new Error('المبلغ لازم يكون أكبر من صفر');
    if (!String(data.category || '').trim()) throw new Error('اختر بند المصروف');
    let paymentId = '';
    if (data.accountId) {
      const acc = D1.maps.account.get(data.accountId);
      if (!acc) throw new Error('الحساب غير موجود');
      const bal = Model.accountBalance(D1, data.accountId);
      if (amount > bal + 0.0001) {
        throw new Error('رصيد ' + acc.name + ' ' + U.money(bal) + ' بس — مينفعش يصرف أكتر');
      }
      const number = await DB.nextNumber('paymentP', 'PAY');
      const pay = {
        id: DB.uid(), number: number, type: 'payment',
        partyType: 'general', partyId: '', partyName: data.category,
        amount: amount, date: data.date || U.today(),
        accountId: data.accountId, method: data.method || 'cash',
        note: data.note || data.category,
        refType: 'expense', createdAt: new Date().toISOString()
      };
      await DB.put('payments', pay);
      paymentId = pay.id;
    }
    const rec = {
      id: DB.uid(), date: data.date || U.today(), category: data.category,
      amount: amount, poId: data.poId || '', lineId: data.lineId || '',
      accountId: data.accountId || '', paymentId: paymentId,
      note: data.note || '', createdAt: new Date().toISOString(),
      createdBy: Perm.user() ? Perm.user().name : ''
    };
    await DB.put('expenses', rec);
    Model.invalidate();
    P2.invalidate();
    await Audit.log('مصروف تشغيلي', 'expense', rec.id, rec.category + ' — ' + U.fmt(amount) + (rec.poId ? ' (على أمر إنتاج)' : ''));
    return rec;
  }

  /* ---------- الأصول (معدات) ---------- */
  async function saveAsset(data) {
    Perm.require('fin.edit');
    const D1 = await Model.load(true);
    const amount = U.num(data.amount);
    if (!String(data.name || '').trim()) throw new Error('اكتب اسم الأصل');
    if (!(amount > 0)) throw new Error('المبلغ لازم يكون أكبر من صفر');
    let paymentId = '';
    if (data.accountId) {
      const bal = Model.accountBalance(D1, data.accountId);
      if (amount > bal + 0.0001) {
        throw new Error('رصيد الحساب ' + U.money(bal) + ' بس — مينفعش يصرف أكتر');
      }
      const number = await DB.nextNumber('paymentP', 'PAY');
      const pay = {
        id: DB.uid(), number: number, type: 'payment',
        partyType: 'asset', partyId: data.supplierId || '', partyName: data.name,
        amount: amount, date: data.date || U.today(),
        accountId: data.accountId, method: data.method || 'cash',
        note: data.note || ('شراء أصل: ' + data.name),
        refType: 'asset', createdAt: new Date().toISOString()
      };
      await DB.put('payments', pay);
      paymentId = pay.id;
    }
    const rec = {
      id: DB.uid(), name: String(data.name).trim(), date: data.date || U.today(),
      amount: amount, category: data.category || 'معدات',
      supplierId: data.supplierId || '', accountId: data.accountId || '',
      paymentId: paymentId, depreciationYears: U.num(data.depreciationYears),
      note: data.note || '', createdAt: new Date().toISOString(),
      createdBy: Perm.user() ? Perm.user().name : ''
    };
    await DB.put('assets', rec);
    Model.invalidate();
    P2.invalidate();
    await Audit.log('شراء أصل', 'asset', rec.id, rec.name + ' — ' + U.fmt(amount));
    return rec;
  }

  /* ---------- إعدادات المرحلة الثانية ---------- */
  async function getSettings() {
    const s = await DB.getMeta('p2settings', null);
    return s || { expenseCategories: ['كهرباء', 'إيجار', 'صيانة', 'نقل', 'أخرى'], defaultOverheadPct: 0, stageSuggestions: ['تشطيب', 'دهان', 'تغليف', 'تجميع'] };
  }

  async function saveSettings(s) {
    Perm.require('admin');
    await DB.setMeta('p2settings', s);
    await Audit.log('تعديل إعدادات الإنتاج', 'settings', 'p2', '');
  }

  return {
    saveStage, saveRoute, saveWorker, kindLabel,
    saveProductionOrder, setProductionStatus, postStageEntry,
    saveAssignment, updateAssignmentRate, saveAdjustment, saveLabourLog,
    accrueSalary, payWorker,
    saveConsumable, buyConsumable, consume, consumableStock, consumableCost,
    saveExpense, saveAsset, getSettings, saveSettings
  };
})();
