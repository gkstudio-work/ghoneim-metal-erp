/* GHONEIM METAL ERP — اختبارات الثوابت (invariants)
   بتتفحص على logic.js بس (منطق الحسابات)، من غير DOM ومن غير أي مكتبة خارجية.
   التشغيل:  node tests/invariants.test.js
   كل اختبار بيبني سيناريو كامل من الصفر ويقارن بأرقام متوقعة محسوبة بالإيد.
   رسالة الفشل بتقول المتوقع والفعلي. */
'use strict';
/* ملف الاختبار بيقبل مسار الكود اللي عايز تفحصه:
     node tests/invariants.test.js                      → ../logic.js
     node tests/invariants.test.js ../index.html         → بيستخرج بلوك GM من الـbundle
     node tests/invariants.test.js /path/to/live-gm.js   → أي نسخة محفوظة من الكود */
var fs = require('fs'), path = require('path'), crypto = require('crypto');
var TARGET = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'logic.js');
var SRC = null;
function loadGM(file) {
  var raw = fs.readFileSync(file, 'utf8'), src = raw;
  if (/<script/i.test(raw)) {
    var re = /<script[^>]*>([\s\S]*?)<\/script>/g, m = null, hit = null;
    while ((m = re.exec(raw))) { if (m[1].indexOf('var GM = (function') >= 0) { hit = m[1]; break; } }
    if (!hit) throw new Error('مفيش بلوك GM جوه ' + file);
    src = hit;
  }
  SRC = src;
  var mod = { exports: {} };
  var fn = new Function('module', 'exports', 'window', 'document', 'self', 'localStorage', 'navigator',
    src + '\n;return (typeof GM !== "undefined") ? GM : module.exports;');
  var g = fn(mod, mod.exports, {}, {}, {},
    { getItem: function () { return null; }, setItem: function () { }, removeItem: function () { } }, {});
  if (!g || typeof g.emptyDB !== 'function') throw new Error('مشفتش GM في ' + file);
  return g;
}
var GM = loadGM(TARGET);
console.log('الكود تحت الاختبار: ' + TARGET);
console.log('بصمة الكود: ' + crypto.createHash('md5').update(String(SRC).replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12));

var pass = 0, fail = 0, failed = [];
function t(name, fn) {
  try { fn(); pass++; console.log('✓ ' + name); }
  catch (e) { fail++; failed.push({ name: name, msg: e.message }); console.log('✗ ' + name); console.log('    ' + e.message); }
}
function eq(actual, expected, label) {
  var a = Number(actual), b = Number(expected);
  if (!isFinite(a) || Math.abs(a - b) > 1e-6) {
    throw new Error((label || '') + ' — المتوقع ' + b + ' — الفعلي ' + (isFinite(a) ? a : String(actual)));
  }
}
function eqStr(actual, expected, label) {
  if (String(actual) !== String(expected)) throw new Error((label || '') + ' — المتوقع "' + expected + '" — الفعلي "' + actual + '"');
}
function ok(cond, label) { if (!cond) throw new Error(label || 'الشرط مش متحقق'); }
function section(txt) { console.log('\n— ' + txt); }

/* ---------- بناء شركة اختبار ---------- */
function newDB(o) {
  o = o || {};
  var d = GM.emptyDB('2026-12-01');
  d.meta.startDate = '2026-12-01';
  d.settings = { defaultPayMode: o.payMode || 'credit', autoAccount: 'a1', invPrefix: o.invPrefix || '', invStart: o.invStart || 1 };
  d.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }, { id: 'a2', name: 'البنك', kind: 'bank', opening: 0 }];
  d.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }, { id: 'w2', name: 'مخزن 2' }];
  d.partners = [{ id: 'c1', name: 'عميل 1', kind: 'customer' }, { id: 's1', name: 'مورد 1', kind: 'supplier' }];
  d.items = [
    { id: 'i1', code: 'A1', name: 'حامل جانبي', unit: 'قطعة', buy: 10, price: 20, min: 0, cost: 10, cat: 'product', types: [], units: [], costRows: [] },
    { id: 'i2', code: 'B1', name: 'حامل وسط', unit: 'قطعة', buy: 12, price: 25, min: 0, cost: 12, cat: 'product', types: [], units: [], costRows: [] }
  ];
  return d;
}
function buy(db, itemId, qty, price, o) {
  o = o || {};
  var po = GM.createPO(db, { partnerId: o.partnerId || 's1', date: o.date || '2026-12-01', payMode: o.payMode || 'credit',
    lines: [{ itemId: itemId, qty: qty, price: price, unitName: o.unitName || '', factor: o.factor || 1 }] });
  var grn = GM.receivePO(db, po.id, null);
  if (grn.error) throw new Error('الشراء فشل: ' + grn.error);
  grn.date = o.date || '2026-12-01';
  return grn;
}
function sell(db, partnerId, lines, o) {
  o = o || {};
  return GM.createSO(db, { partnerId: partnerId, date: o.date || '2026-12-01', lines: lines, payMode: o.payMode || 'credit' });
}
function deliver(db, so, qtys, o) {
  o = o || {};
  var r = GM.deliverSO(db, so.id, qtys || null);
  if (r.error) throw new Error('التسليم فشل: ' + r.error);
  var dn = r.ok || r;
  dn.date = o.date || '2026-12-01';
  return dn;
}
function invoice(db, so, qtys, o) {
  o = o || {};
  var r = GM.invoiceSO(db, so.id, qtys || null);
  if (r.error) throw new Error('الفاتورة فشلت: ' + r.error);
  r.ok.date = o.date || '2026-12-01';
  return r.ok;
}
function movesSum(db, itemId, whId) {
  return db.moves.filter(function (m) { return m.itemId === itemId && (m.whId || '') === (whId || ''); })
    .reduce(function (s, m) { return s + (Number(m.qty) || 0); }, 0);
}
function lotsQty(db, itemId, whId) {
  return GM.whLots(db, itemId, whId).reduce(function (s, l) { return s + l.qty; }, 0);
}
function snap(db) {
  var s = { cash: {}, partners: {}, phys: {}, value: {}, whValue: {}, profit: null, stock: 0 };
  db.accounts.forEach(function (a) { s.cash[a.id] = GM.accountBalance(db, a.id); });
  db.partners.forEach(function (p) { s.partners[p.id] = GM.partnerBalance(db, p.id); });
  db.items.forEach(function (i) {
    s.phys[i.id] = GM.physical(db, i.id);
    s.value[i.id] = GM.stockValueFor(db, i.id);
    db.whs.forEach(function (w) { s.whValue[i.id + '@' + w.id] = GM.whValueFor(db, i.id, w.id); });
  });
  s.stock = GM.stockValue(db);
  s.profit = GM.coProfit(db).profit;
  s.cogs = GM.coProfit(db).cogs;
  s.revenue = GM.coProfit(db).revenue;
  s.docs = db.docs.length;
  s.moves = db.moves.length;
  return s;
}
function sameSnap(a, b, label) {
  var keys = ['cash', 'partners', 'phys', 'value', 'whValue'];
  keys.forEach(function (k) {
    Object.keys(a[k]).forEach(function (id) {
      if (Math.abs(Number(a[k][id]) - Number(b[k][id])) > 1e-6) {
        throw new Error(label + ' — ' + k + '[' + id + '] قبل ' + a[k][id] + ' وبعد العكس ' + b[k][id] + ' (الفرق ' + (Number(b[k][id]) - Number(a[k][id])) + ')');
      }
    });
  });
  eq(b.stock, a.stock, label + ' — قيمة المخزون');
  eq(b.profit, a.profit, label + ' — صافي الربح');
  eq(b.revenue, a.revenue, label + ' — الإيراد');
  eq(b.cogs, a.cogs, label + ' — تكلفة المبيعات');
}

/* ---------- دفتر القيود المزدوجة المبني من المستندات (للفحص بس) ----------
   كل مستند بيتحوّل لقيود مدين/دائن. القيد متوازن لو مجموع المدين = مجموع الدائن،
   ورصيد أي حساب طالع من الدفتر لازم يساوي رصيد البرنامج. */
function journal(db) {
  var rows = [];
  function add(doc, side, acc, amt, note) {
    amt = Math.round((Number(amt) || 0) * 1e6) / 1e6;
    if (!amt) return;
    if (amt < 0) { side = (side === 'dr' ? 'cr' : 'dr'); amt = -amt; }
    rows.push({ doc: doc.no, kind: doc.kind, side: side, acc: acc, amt: amt, note: note || '' });
  }
  function stockOf(doc) {
    var net = 0;
    db.moves.filter(function (m) { return m.docId === doc.id; }).forEach(function (m) {
      var v = (Number(m.qty) || 0) * (Number(m.cost) || 0);
      add(doc, v >= 0 ? 'dr' : 'cr', 'inv:' + (m.whId || ''), Math.abs(v), m.kind);
      net += v;
    });
    return net;
  }
  function payRows(doc, side) {
    var s = 0;
    (doc.pay || []).forEach(function (p) { add(doc, side, 'cash:' + p.accountId, Math.abs(Number(p.amount) || 0)); s += Number(p.amount) || 0; });
    return s;
  }
  (db.docs || []).forEach(function (d) {
    if (d.reversed) return;
    var total = GM.docTotal(d), net = GM.netTotal(d), tax = Number(d.taxAmt) || 0, sd;
    switch (d.kind) {
      case 'opening': payRows(d, 'dr'); add(d, 'cr', 'equity:opening', (d.pay || []).reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0)); break;
      case 'receipt': payRows(d, 'dr'); add(d, 'cr', 'partner:' + d.partnerId, total); break;
      case 'payment': payRows(d, 'cr'); add(d, 'dr', 'partner:' + d.partnerId, total); break;
      case 'expense': payRows(d, 'cr'); add(d, 'dr', 'expense', total); break;
      case 'income': payRows(d, 'dr'); add(d, 'cr', 'income', total); break;
      case 'invoice': add(d, 'dr', 'partner:' + d.partnerId, total); add(d, 'cr', 'revenue', net); add(d, 'cr', 'tax', tax); break;
      case 'grn': stockOf(d); add(d, 'cr', 'partner:' + d.partnerId, total); break;
      case 'delivery': sd = stockOf(d); add(d, 'dr', 'cogs', -sd); break;
      case 'transfer': stockOf(d); break;
      case 'damage': sd = stockOf(d); add(d, 'dr', 'loss:damage', -sd); break;
      case 'stocktake': sd = stockOf(d); add(d, 'dr', 'adjust:stocktake', -sd); break;
      case 'production': sd = stockOf(d); add(d, 'cr', 'labour:capitalized', sd); break;
      case 'ret':
        sd = stockOf(d);
        if (d.dir === 'out') { add(d, 'dr', 'partner:' + d.partnerId, total); add(d, 'cr', 'purchase-returns', total + sd); }
        else { add(d, 'cr', 'partner:' + d.partnerId, total); add(d, 'dr', 'sales-returns', total - sd); }
        break;
      case 'cxout': sd = stockOf(d); add(d, 'cr', 'intercompany', -sd); break;
      case 'cxin': sd = stockOf(d); add(d, 'dr', 'intercompany', sd); break;
      default: break; /* أمر شراء / أمر بيع / عرض سعر: مفيش قيود مالية */
    }
  });
  return rows;
}
function accOf(rows, key) {
  return rows.reduce(function (s, r) { return s + (r.acc === key ? (r.side === 'dr' ? r.amt : -r.amt) : 0); }, 0);
}
function docBalance(rows, docNo) {
  return rows.filter(function (r) { return r.doc === docNo; })
    .reduce(function (s, r) { return s + (r.side === 'dr' ? r.amt : -r.amt); }, 0);
}

/* ================= ١) حركات المخزون = رصيد الصنف في كل مخزن ================= */
section('١) حركات المخزون = رصيد الصنف في كل مخزن');
t('١-أ) سيناريو كامل (شراء، تحويل، تسليم، تالف، مرتجع): الرصيد = مجموع الحركات في كل مخزن', function () {
  var db = newDB();
  buy(db, 'i1', 100, 10);
  buy(db, 'i1', 50, 12);
  var tr = GM.createTransfer(db, { fromWh: 'w1', toWh: 'w2', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 30, factor: 1 }] });
  ok(tr.ok, 'التحويل فشل: ' + (tr.error || ''));
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 20, price: 20, factor: 1 }]);
  deliver(db, so);
  var dm = GM.createDamage(db, { whId: 'w1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 5, factor: 1 }], reason: 'كسر' });
  ok(dm.ok, 'التالف فشل: ' + (dm.error || ''));
  var rt = GM.createReturn(db, { dir: 'in', partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 3, price: 20, factor: 1 }] });
  ok(rt.ok, 'المرتجع فشل: ' + (rt.error || ''));
  /* المتوقع: w1 = 100 + 50 - 30 - 20 - 5 + 3 = 98 ، w2 = 30 */
  eq(GM.physical(db, 'i1', 'w1'), 98, 'رصيد i1 في w1');
  eq(GM.physical(db, 'i1', 'w2'), 30, 'رصيد i1 في w2');
  eq(movesSum(db, 'i1', 'w1'), 98, 'مجموع حركات i1 في w1');
  eq(movesSum(db, 'i1', 'w2'), 30, 'مجموع حركات i1 في w2');
  eq(lotsQty(db, 'i1', 'w1'), 98, 'مجموع كميات لوطات i1 في w1');
  eq(lotsQty(db, 'i1', 'w2'), 30, 'مجموع كميات لوطات i1 في w2');
  eq(GM.physical(db, 'i1'), 128, 'إجمالي رصيد i1 على المخازن');
  eq(GM.physical(db, 'i2', 'w1'), 0, 'رصيد i2 (مالوش حركة)');
  db.items.forEach(function (it) {
    var sum = db.whs.reduce(function (s, w) { return s + movesSum(db, it.id, w.id); }, 0);
    eq(GM.physical(db, it.id), sum, 'إجمالي ' + it.name + ' = مجموع حركاته على المخازن');
  });
  var orphan = db.moves.filter(function (m) { return !db.whs.some(function (w) { return w.id === m.whId; }); }).length;
  eq(orphan, 0, 'حركات على مخزن مش موجود');
});

/* ================= ٢) قيمة المخزون = مجموع (كمية اللوط × تكلفته) ================= */
section('٢) قيمة المخزون = مجموع (كمية اللوط × تكلفته)');
t('٢-أ) شراءين بسعرين مختلفين + تسليم ٨٠: القيمة بالـFIFO = ٨٠٠', function () {
  var db = newDB();
  buy(db, 'i1', 100, 10);      /* 1000 */
  buy(db, 'i1', 50, 12);       /* 600 */
  eq(GM.stockValue(db), 1600, 'قيمة المخزون بعد الشراءين');
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 80, price: 20, factor: 1 }]);
  deliver(db, so);
  /* فاضل 20 × 10 + 50 × 12 = 200 + 600 = 800 */
  eq(GM.stockValueFor(db, 'i1'), 800, 'قيمة i1 بعد التسليم');
  eq(GM.stockValue(db), 800, 'إجمالي قيمة المخزون');
  var fromLots = GM.lots(db, 'i1').reduce(function (s, l) { return s + l.qty * l.cost; }, 0);
  eq(GM.stockValueFor(db, 'i1'), fromLots, 'قيمة i1 = مجموع (كمية اللوط × تكلفته)');
  eq(GM.whValue(db, 'w1'), 800, 'قيمة مخزن w1');
  eq(GM.whValue(db, 'w2'), 0, 'قيمة مخزن w2');
  eq(GM.avgCost(db, 'i1'), 800 / 70, 'متوسط تكلفة i1');
});

t('٢-ب) توزيع على مخزنين: كل مخزن بيتكلّف بلوطاته هو، والمجموع = قيمة الصنف', function () {
  var db = newDB();
  buy(db, 'i1', 100, 10);                                  /* w1: 100 @ 10 */
  var tr = GM.createTransfer(db, { fromWh: 'w1', toWh: 'w2', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 40, factor: 1 }] });
  ok(tr.ok, 'التحويل فشل: ' + (tr.error || ''));
  buy(db, 'i1', 100, 15);                                  /* w1: 60 @ 10 + 100 @ 15 */
  eq(GM.whValueFor(db, 'i1', 'w1'), 60 * 10 + 100 * 15, 'قيمة i1 في w1');
  eq(GM.whValueFor(db, 'i1', 'w2'), 40 * 10, 'قيمة i1 في w2');
  eq(GM.stockValueFor(db, 'i1'), 60 * 10 + 100 * 15 + 400, 'قيمة i1 على المخزنين');
  var byWh = db.whs.reduce(function (s, w) { return s + GM.whValue(db, w.id); }, 0);
  eq(GM.stockValue(db), byWh, 'إجمالي قيمة المخزون = مجموع قيم المخازن');
  var fromLots = GM.lots(db, 'i1').reduce(function (s, l) { return s + l.qty * l.cost; }, 0);
  eq(GM.stockValueFor(db, 'i1'), fromLots, 'قيمة i1 = مجموع اللوطات');
  /* التحويل مايغيّرش القيمة: قيمة ٤٠ وحدة كانت في w1 وراحت w2 بنفس التكلفة */
  eq(GM.stockValue(db), 60 * 10 + 100 * 15 + 400, 'التحويل ما غيّرش إجمالي القيمة');
});

/* ================= ٣) رصيد الطرف = مجموع مستنداته ================= */
section('٣) رصيد الطرف = مجموع مستنداته');
t('٣-أ) عميل ومورد: فاتورة/تحصيل/مرتجع/استلام/دفعة — الأرصدة بأرقام محسوبة', function () {
  var db = newDB();
  buy(db, 'i1', 100, 10);                                              /* مورد: -1000 */
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 10, price: 20, factor: 1 }]);
  deliver(db, so);
  invoice(db, so);                                                     /* عميل: +200 */
  GM.addReceipt(db, { partnerId: 'c1', amount: 120, accountId: 'a1', date: '2026-12-01' });   /* +80 */
  GM.createReturn(db, { dir: 'in', partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 1, price: 20, factor: 1 }] }); /* +60 */
  GM.addPayment(db, { partnerId: 's1', amount: 400, accountId: 'a1', date: '2026-12-01' });   /* -600 */
  GM.createReturn(db, { dir: 'out', partnerId: 's1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 2, price: 10, factor: 1 }] }); /* -580 */
  eq(GM.partnerBalance(db, 'c1'), 60, 'رصيد العميل c1');
  eq(GM.partnerBalance(db, 's1'), -580, 'رصيد المورد s1');
  var k = GM.kpis(db, '2026-12-01', '2026-12-31');
  eq(k.custDue, 60, 'مستحق على العملاء في اللوحة');
  eq(k.suppDue, 580, 'مستحق للموردين في اللوحة');
  /* نفس الرقم لو اتحسب من المستندات نفسها */
  var byDocs = db.docs.filter(function (d) { return !d.reversed && d.partnerId === 'c1'; })
    .reduce(function (s, d) {
      if (d.kind === 'invoice') return s + GM.docTotal(d);
      if (d.kind === 'receipt') return s - GM.docTotal(d);
      if (d.kind === 'ret') return s + (d.dir === 'out' ? GM.docTotal(d) : -GM.docTotal(d));
      return s;
    }, 0);
  eq(byDocs, 60, 'رصيد c1 من مجموع مستنداته');
});

t('٣-ب) المستند المعكوس مايدخلش في رصيد الطرف', function () {
  var db = newDB();
  buy(db, 'i1', 100, 10);
  eq(GM.partnerBalance(db, 's1'), -1000, 'رصيد المورد بعد الاستلام');
  var grn = db.docs.filter(function (d) { return d.kind === 'grn'; })[0];
  var r = GM.reverseDoc(db, grn.id, 'تجربة');
  ok(r.ok, 'عكس الاستلام فشل: ' + (r.error || ''));
  eq(GM.partnerBalance(db, 's1'), 0, 'رصيد المورد بعد عكس الاستلام');
});

/* ================= ٤) الإيراد − تكلفة المبيعات − المصاريف = صافي الربح ================= */
section('٤) الإيراد − تكلفة المبيعات − المصاريف = صافي الربح (للفترة ولليوم)');
function twoDays() {
  var db = newDB();
  /* يوم ١: 2026-12-01 */
  buy(db, 'i1', 100, 10, { date: '2026-12-01' });
  var so1 = sell(db, 'c1', [{ itemId: 'i1', qty: 10, price: 20, factor: 1 }], { date: '2026-12-01' });
  deliver(db, so1, null, { date: '2026-12-01' });
  invoice(db, so1, null, { date: '2026-12-01' });              /* إيراد 200، تكلفة 100 */
  GM.addExpense(db, { amount: 50, accountId: 'a1', cat: 'ec_admin', date: '2026-12-01', note: 'كهربا' });
  /* يوم ٢: 2026-12-02 */
  buy(db, 'i2', 20, 12, { date: '2026-12-02' });
  var so2 = sell(db, 'c1', [{ itemId: 'i2', qty: 2, price: 30, factor: 1 }], { date: '2026-12-02' });
  deliver(db, so2, null, { date: '2026-12-02' });
  invoice(db, so2, null, { date: '2026-12-02' });              /* إيراد 60، تكلفة 24 */
  GM.addExpense(db, { amount: 20, accountId: 'a1', cat: 'ec_gen', date: '2026-12-02', note: 'نقل' });
  return db;
}
t('٤-أ) الأرقام المتوقعة: إيراد ٢٦٠، تكلفة ١٢٤، مصاريف ٧٠، ربح ٦٦', function () {
  var db = twoDays();
  var p = GM.coProfit(db);
  eq(p.revenue, 260, 'الإيراد');
  eq(p.cogs, 124, 'تكلفة البضاعة المبيعة');
  eq(p.expenses, 70, 'المصاريف');
  eq(p.profit, 66, 'صافي الربح');
  eq(p.profit, p.revenue - p.cogs - p.expenses, 'الربح = إيراد − تكلفة − مصاريف');
});

t('٤-ب) الإيراد والمصاريف بتتقطع بالفترة وباليوم صح', function () {
  var db = twoDays();
  var d1 = GM.kpis(db, '2026-12-01', '2026-12-01'), d2 = GM.kpis(db, '2026-12-02', '2026-12-02');
  var all = GM.kpis(db, '2026-12-01', '2026-12-31');
  eq(d1.sales, 200, 'مبيعات يوم ١');
  eq(d1.expenses, 50, 'مصاريف يوم ١');
  eq(d2.sales, 60, 'مبيعات يوم ٢');
  eq(d2.expenses, 20, 'مصاريف يوم ٢');
  eq(all.sales, 260, 'مبيعات الفترة');
  eq(all.expenses, 70, 'مصاريف الفترة');
  eq(d1.sales + d2.sales, all.sales, 'مجموع الأيام = الفترة (مبيعات)');
  eq(d1.expenses + d2.expenses, all.expenses, 'مجموع الأيام = الفترة (مصاريف)');
  /* ربح اليوم لازم يتقطع برد — التكلفة بتاعة فواتير اليوم نفسه */
  function dayProfit(from, to) {
    var cogs = 0;
    db.docs.forEach(function (d) {
      if (d.reversed || d.kind !== 'invoice' || d.date < from || d.date > to) return;
      var so = db.docs.filter(function (x) { return x.kind === 'sale' && x.no === d.ref; })[0];
      d.lines.forEach(function (l) {
        var sl = so ? so.lines.filter(function (x) { return x.id === l.soLineId; })[0] : null;
        cogs += (Number(l.qty) || 0) * (sl && sl.cost != null ? Number(sl.cost) : GM.avgCost(db, l.itemId));
      });
    });
    var k = GM.kpis(db, from, to);
    return { cogs: cogs, profit: k.sales - cogs - k.expenses };
  }
  var p1 = dayProfit('2026-12-01', '2026-12-01'), p2 = dayProfit('2026-12-02', '2026-12-02');
  eq(p1.cogs, 100, 'تكلفة يوم ١');
  eq(p1.profit, 50, 'ربح يوم ١ = 200 − 100 − 50');
  eq(p2.cogs, 24, 'تكلفة يوم ٢');
  eq(p2.profit, 16, 'ربح يوم ٢ = 60 − 24 − 20');
  eq(p1.profit + p2.profit, GM.coProfit(db).profit, 'ربح اليومين = ربح البرنامج كله');
});

t('٤-ج) مستند «إيراد» يدخل في الإيراد (زي الفواتير)', function () {
  var db = newDB();
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 1, price: 100, factor: 1 }]);
  buy(db, 'i1', 10, 10);
  deliver(db, so);
  invoice(db, so);
  GM.addIncome(db, { amount: 300, accountId: 'a2', date: '2026-12-01', note: 'إيراد خدمات' });
  eq(GM.coProfit(db).revenue, 400, 'الإيراد (فاتورة ١٠٠ + مستند إيراد ٣٠٠)');
  eq(GM.coProfit(db).profit, 390, 'الربح = 400 − 10 تكلفة');
});

/* [spec] الاختبار ده مقصود إنه فاشل لحد ما البنّاء يصلح createPR.
   المشكلة: createPR (سطر ٨٠٠ في logic.js) بيبني المستند من غير materials،
   و finishPR (سطر ٨١٢) بيحسب الوحدة = (العمالة + d.materials) ÷ الكمية،
   فالنتيجة دايمًا العمالة بس والمواد بتضيع من غير رسالة.
   الإصلاح المطلوب في سطر ٨٠٢ (جوه كائن المستند في createPR):
     materials: Number(data.materials) || 0,
   ومعاه، لو عايز يتحسب من الشاشة، خانة «مواد» في فورم أمر التشغيل (app.js: prForm). */
t('٤-د) [spec] مواد أمر التشغيل بتتحفظ في المستند وبتدخل في تكلفة الوحدة', function () {
  var db = newDB();
  var pr = GM.createPR(db, { itemId: 'i2', qty: 5, date: '2026-12-01', stages: [{ pieces: 15, rate: 2 }], materials: 10 });
  eq(GM.labourTotal(pr), 30, 'العمالة (١٥ × ٢)');
  var before = GM.stockValueFor(db, 'i2');
  var f = GM.finishPR(db, pr.id);
  ok(f.ok, 'إنهاء التشغيل فشل: ' + (f.error || ''));
  eq(f.ok.unitCost, 8, 'تكلفة الوحدة (٣٠ عمالة + ١٠ مواد) ÷ ٥');
  eq(GM.stockValueFor(db, 'i2') - before, 40, 'قيمة الداخل للمخزن (٥ × ٨)');
});

t('٤-و) مرتجع العميل بيقلّل الإيراد والتكلفة مع بعض (مش بيقلّل الإيراد بس)', function () {
  var db = newDB();
  buy(db, 'i1', 100, 10);
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 10, price: 20, factor: 1 }]);
  deliver(db, so);
  invoice(db, so);                                              /* إيراد 200، تكلفة 100 */
  GM.createReturn(db, { dir: 'in', partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 2, price: 20, factor: 1 }] });
  var p = GM.coProfit(db);
  eq(p.revenue, 160, 'الإيراد بعد مرتجع ٢ × ٢٠ (٢٠٠ − ٤٠)');
  eq(p.cogs, 80, 'التكلفة بعد المرتجع (١٠٠ − ٢ × ١٠)');
  eq(p.profit, 80, 'الربح (١٦٠ − ٨٠)');
  eq(GM.partnerBalance(db, 'c1'), 160, 'رصيد العميل بعد المرتجع');
});

/* ================= ٥) مدين = دائن في القيود المزدوجة ================= */
section('٥) مجموع مدين = مجموع دائن (القيود المزدوجة)');
function fullCompany() {
  var db = newDB();
  GM.addOpening(db, { accountId: 'a2', amount: 5000, date: '2026-12-01' });
  buy(db, 'i1', 100, 10);                                        /* 1000 */
  buy(db, 'i2', 20, 12);                                         /* 240 */
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 10, price: 20, factor: 1 }]);
  deliver(db, so);
  invoice(db, so);                                               /* 200 */
  GM.addReceipt(db, { partnerId: 'c1', amount: 120, accountId: 'a1', date: '2026-12-01', advance: true });
  GM.addPayment(db, { partnerId: 's1', amount: 400, accountId: 'a1', date: '2026-12-01', advance: true });
  GM.addExpense(db, { amount: 50, accountId: 'a1', cat: 'ec_admin', date: '2026-12-01' });
  GM.addIncome(db, { amount: 300, accountId: 'a2', date: '2026-12-01', note: 'إيراد' });
  var tr = GM.createTransfer(db, { fromWh: 'w1', toWh: 'w2', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 20, factor: 1 }] });
  ok(tr.ok, 'التحويل فشل: ' + (tr.error || ''));
  var dm = GM.createDamage(db, { whId: 'w1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 2, factor: 1 }], reason: 'كسر' });
  ok(dm.ok, 'التالف فشل: ' + (dm.error || ''));
  GM.createStocktake(db, { whId: 'w1', date: '2026-12-01', lines: [{ itemId: 'i2', counted: 18 }] });
  GM.createReturn(db, { dir: 'in', partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 1, price: 20, factor: 1 }] });
  GM.createReturn(db, { dir: 'out', partnerId: 's1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 2, price: 10, factor: 1 }] });
  var pr = GM.createPR(db, { itemId: 'i2', qty: 5, date: '2026-12-01', stages: [{ pieces: 15, rate: 2 }] });
  var fin = GM.finishPR(db, pr.id);
  ok(fin.ok, 'إنهاء التشغيل فشل: ' + (fin.error || ''));
  return db;
}
t('٥-أ) كل مستند قيده متوازن (مدين = دائن)', function () {
  var db = fullCompany(), rows = journal(db);
  ok(rows.length > 0, 'مفيش قيود اتبنت');
  db.docs.filter(function (d) { return !d.reversed; }).forEach(function (d) {
    var b = docBalance(rows, d.no);
    eq(b, 0, 'قيد المستند ' + d.no + ' (' + d.kind + ') غير متوازن — الفرق مدين−دائن');
  });
  var dr = rows.reduce(function (s, r) { return s + (r.side === 'dr' ? r.amt : 0); }, 0);
  var cr = rows.reduce(function (s, r) { return s + (r.side === 'cr' ? r.amt : 0); }, 0);
  eq(dr, cr, 'مجموع المدين = مجموع الدائن');
});

t('٥-ب) أرصدة الدفتر = أرصدة البرنامج (خزائن، بنوك، عملاء، موردين، مخزون)', function () {
  var db = fullCompany(), rows = journal(db);
  db.accounts.forEach(function (a) { eq(accOf(rows, 'cash:' + a.id), GM.accountBalance(db, a.id), 'رصيد ' + a.name + ' في الدفتر'); });
  db.partners.forEach(function (p) { eq(accOf(rows, 'partner:' + p.id), GM.partnerBalance(db, p.id), 'رصيد ' + p.name + ' في الدفتر'); });
  db.whs.forEach(function (w) { eq(accOf(rows, 'inv:' + w.id), GM.whValue(db, w.id), 'قيمة مخزون ' + w.name + ' في الدفتر'); });
  eq(accOf(rows, 'inv:w1') + accOf(rows, 'inv:w2'), GM.stockValue(db), 'قيمة المخزون كلها');
  eq(GM.accountBalance(db, 'a1'), -330, 'رصيد الخزنة (١٢٠ − ٤٠٠ − ٥٠)');
  eq(GM.accountBalance(db, 'a2'), 5300, 'رصيد البنك (٥٠٠٠ + ٣٠٠)');
  eq(GM.stockValue(db), 1116, 'قيمة المخزون (٨٧٠ + ٢٤٦)');
});

t('٥-ج) مستندات الفلوس بس: كل حركة كاش ليها طرف مقابل بنفس المبلغ', function () {
  var db = fullCompany(), rows = journal(db);
  var money = db.docs.filter(function (d) {
    return !d.reversed && ['receipt', 'payment', 'expense', 'income', 'opening'].indexOf(d.kind) >= 0;
  });
  ok(money.length >= 5, 'مستندات الفلوس قليلة: ' + money.length);
  money.forEach(function (d) {
    var cash = (d.pay || []).reduce(function (s, p) { return s + Math.abs(Number(p.amount) || 0); }, 0);
    var other = rows.filter(function (r) { return r.doc === d.no && r.acc.indexOf('cash:') !== 0; })
      .reduce(function (s, r) { return s + r.amt; }, 0);
    eq(cash, other, 'حركة الكاش في ' + d.no + ' (' + d.kind + ') لازم تساوي الطرف المقابل');
  });
});

/* ================= ٦) عكس أي مستند يرجّع كل الأرصدة زي ما كانت ================= */
section('٦) عكس أي مستند يرجّع كل الأرصدة بالظبط زي قبل المستند');
function baseCompany(payMode) {
  var db = newDB({ payMode: payMode || 'credit' });
  buy(db, 'i1', 100, 10);
  buy(db, 'i2', 40, 12);
  GM.addReceipt(db, { partnerId: 'c1', amount: 250, accountId: 'a1', date: '2026-12-01', advance: true });
  GM.addOpening(db, { accountId: 'a2', amount: 1000, date: '2026-12-01' });
  GM.addExpense(db, { amount: 70, accountId: 'a1', cat: 'ec_admin', date: '2026-12-01' });
  return db;
}
function reversalCase(label, build, act) {
  var db = build();
  var before = snap(db);
  var doc = act(db);
  ok(doc && doc.no, label + ': المستند ماتعملش');
  var after = snap(db);
  var changed = after.stock !== before.stock || after.cash.a1 !== before.cash.a1 ||
    after.partners.c1 !== before.partners.c1 || after.partners.s1 !== before.partners.s1 ||
    after.profit !== before.profit || after.moves !== before.moves;
  ok(changed, label + ': المستند ماغيّرش أي رصيد — السيناريو فاضي');
  var movesOfDoc = db.moves.filter(function (m) { return m.docId === doc.id; }).map(function (m) { return m.id; });
  var movesAll = db.moves.map(function (m) { return m.id; });
  var totalBefore = GM.docTotal(doc), linesBefore = JSON.stringify(doc.lines);
  var r = GM.reverseDoc(db, doc.id, 'اختبار');
  ok(r.ok, label + ': العكس فشل — ' + (r.error || ''));
  sameSnap(before, snap(db), label);
  /* مفيش حركة اتمسحت — العكس بيضيف حركة معاكسة */
  var nowIds = db.moves.map(function (m) { return m.id; });
  movesAll.forEach(function (id) { ok(nowIds.indexOf(id) >= 0, label + ': حركة مخزون اتمسحت (' + id + ')'); });
  eq(db.moves.length, movesAll.length + movesOfDoc.length, label + ': عدد حركات العكس');
  /* المستند نفسه مااتغيّرش في أرقامه */
  eq(GM.docTotal(doc), totalBefore, label + ': إجمالي المستند اتغيّر بعد العكس');
  eqStr(JSON.stringify(doc.lines), linesBefore, label + ': سطور المستند اتغيّرت بعد العكس');
  ok(doc.reversed === true, label + ': المستند مش متعلّم كمعكوس');
  ok((db.audit || []).some(function (a) { return a.action === 'عكس مستند'; }), label + ': مفيش سطر في السجل للعكس');
}
t('٦-أ) عكس تحصيل من عميل', function () {
  reversalCase('تحصيل', function () { return baseCompany(); }, function (db) {
    return GM.addReceipt(db, { partnerId: 'c1', amount: 300, accountId: 'a1', date: '2026-12-01', advance: true });
  });
});
t('٦-ب) عكس دفعة لمورد', function () {
  reversalCase('دفعة', function () { return baseCompany(); }, function (db) {
    return GM.addPayment(db, { partnerId: 's1', amount: 400, accountId: 'a1', date: '2026-12-01', advance: true });
  });
});
t('٦-ج) عكس إذن استلام (شراء كاش: بيتعكس معاه الدفع التلقائي)', function () {
  reversalCase('استلام', function () { return baseCompany(); }, function (db) {
    return buy(db, 'i1', 10, 10, { payMode: 'cash' });
  });
});
t('٦-د) عكس تسليم', function () {
  reversalCase('تسليم', function () { return baseCompany(); }, function (db) {
    var so = sell(db, 'c1', [{ itemId: 'i1', qty: 12, price: 20, factor: 1 }]);
    return deliver(db, so);
  });
});
t('٦-هـ) عكس فاتورة (فاتورة آجلة على تسليم موجود)', function () {
  reversalCase('فاتورة', function () {
    var db = baseCompany();
    var so = sell(db, 'c1', [{ itemId: 'i1', qty: 12, price: 20, factor: 1 }]);
    deliver(db, so);
    return db;
  }, function (db) {
    var so = db.docs.filter(function (d) { return d.kind === 'sale'; })[0];
    return invoice(db, so);
  });
});
t('٦-و) عكس تسليم تكلفته مش عدد صحيح يرجّع القيمة بالظبط', function () {
  var db = newDB();
  buy(db, 'i1', 1, 10);
  buy(db, 'i1', 2, 11);                        /* 1@10 + 2@11 = 32 */
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 3, price: 20, factor: 1 }]);
  var dn = deliver(db, so);                    /* تكلفة الوحدة 32 ÷ 3 = 10.6667 */
  var r = GM.reverseDoc(db, dn.id, 'اختبار');
  ok(r.ok, 'العكس فشل: ' + (r.error || ''));
  eq(GM.stockValueFor(db, 'i1'), 32, 'قيمة المخزون بعد عكس التسليم (١ × ١٠ + ٢ × ١١)');
  eq(GM.physical(db, 'i1'), 3, 'الكمية بعد عكس التسليم');
});

/* ================= ٧) ترقيم المستندات مايتكررش ================= */
section('٧) ترقيم المستندات مايتكررش لنفس الشركة');
t('٧-أ) كل أرقام المستندات فريدة، وكل نوع بيتسلسل من ١', function () {
  var db = newDB();
  var i;
  for (i = 0; i < 3; i++) buy(db, 'i1', 10, 10);
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 3, price: 20, factor: 1 }]);
  deliver(db, so); invoice(db, so);
  GM.addReceipt(db, { partnerId: 'c1', amount: 10, accountId: 'a1', date: '2026-12-01', advance: true });
  GM.addPayment(db, { partnerId: 's1', amount: 10, accountId: 'a1', date: '2026-12-01', advance: true });
  GM.addExpense(db, { amount: 5, accountId: 'a1', cat: 'ec_admin', date: '2026-12-01' });
  GM.addIncome(db, { amount: 5, accountId: 'a2', date: '2026-12-01' });
  GM.createReturn(db, { dir: 'in', partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 1, price: 20, factor: 1 }] });
  GM.createTransfer(db, { fromWh: 'w1', toWh: 'w2', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 1, factor: 1 }] });
  GM.createQuotation(db, { partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 1, price: 20, factor: 1 }] });
  GM.addOpening(db, { accountId: 'a2', amount: 100, date: '2026-12-01' });
  var seen = {}, dup = [];
  db.docs.forEach(function (d) { if (seen[d.no]) dup.push(d.no); seen[d.no] = 1; });
  eq(dup.length, 0, 'أرقام مكررة: ' + dup.join('، '));
  eqStr(db.docs.filter(function (d) { return d.kind === 'grn'; }).map(function (d) { return d.no; }).join(','),
    'GRN-00001,GRN-00002,GRN-00003', 'تسلسل أذون الاستلام');
  eqStr(db.docs.filter(function (d) { return d.kind === 'invoice'; })[0].no, 'INV-00001', 'رقم أول فاتورة');
  eqStr(db.docs.filter(function (d) { return d.kind === 'receipt'; })[0].no, 'RC-00001', 'رقم أول تحصيل');
  eqStr(db.docs.filter(function (d) { return d.kind === 'opening'; })[0].no, 'OB-00001', 'رقم أول رصيد افتتاحي');
});

t('٧-ب) بادئة ورقم بداية الفواتير من الإعدادات + مفيش تكرار', function () {
  var db = newDB({ invPrefix: 'GM', invStart: 100 });
  buy(db, 'i1', 100, 10);
  var nos = [];
  for (var i = 0; i < 3; i++) {
    var so = sell(db, 'c1', [{ itemId: 'i1', qty: 1, price: 20, factor: 1 }]);
    deliver(db, so);
    nos.push(invoice(db, so).no);
  }
  eqStr(nos.join(','), 'GM-00100,GM-00101,GM-00102', 'أرقام الفواتير بالبادئة');
  eq(nos.filter(function (n, k) { return nos.indexOf(n) !== k; }).length, 0, 'في رقم فاتورة مكرر');
});

t('٧-ج) العمليات اللي بتفشل ماستهلكش أرقام', function () {
  var db = newDB();
  buy(db, 'i1', 10, 10);
  var seqBefore = JSON.stringify(db.seq);
  var po = GM.createPO(db, { partnerId: 's1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 10, price: 10, factor: 1 }] });
  var seqAfterPo = JSON.stringify(db.seq);
  var lineId = po.lines[0].id;
  var bad = {}; bad[lineId] = 50;
  var r1 = GM.receivePO(db, po.id, bad);                    /* كمية أكبر من المتبقي */
  ok(r1.error, 'استلام بكمية أكبر من المتبقي مافشلش');
  eqStr(JSON.stringify(db.seq), seqAfterPo, 'الاستلام الفاشل استهلك رقم إذن استلام');
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 500, price: 20, factor: 1 }]);
  var seqAfterSo = JSON.stringify(db.seq);
  var r2 = GM.deliverSO(db, so.id, null);                    /* مفيش رصيد كفاية */
  ok(r2.error, 'تسليم من غير رصيد مافشلش');
  eqStr(JSON.stringify(db.seq), seqAfterSo, 'التسليم الفاشل استهلك رقم');
  var so2 = sell(db, 'c1', [{ itemId: 'i1', qty: 1, price: 20, factor: 1 }]);
  var seqAfterSo2 = JSON.stringify(db.seq);
  var r3 = GM.invoiceSO(db, so2.id, null);                   /* من غير تسليم */
  ok(r3.error, 'فاتورة من غير تسليم مافشلتش');
  eqStr(JSON.stringify(db.seq), seqAfterSo2, 'الفاتورة الفاشلة استهلكت رقم');
  var seqAfterAll = JSON.stringify(db.seq);
  GM.createTransfer(db, { fromWh: 'w1', toWh: 'w1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 1, factor: 1 }] });
  GM.createDamage(db, { whId: 'w1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 999, factor: 1 }] });
  eqStr(JSON.stringify(db.seq), seqAfterAll, 'تحويل/تالف فاشل استهلك رقم');
  ok(seqBefore !== seqAfterPo, 'السيناريو ماعملش أي مستند — الاختبار فاضي');
});

t('٧-د) كل شركة ليها ترقيمها المستقل (نقل بين شركتين)', function () {
  var a = newDB(), b = newDB();
  buy(a, 'i1', 10, 10);
  var r = GM.crossTransfer(a, b, { itemId: 'i1', qty: 4, date: '2026-12-01' });
  ok(r.ok, 'النقل بين الشركتين فشل: ' + (r.error || ''));
  eqStr(r.ok.out.no, 'CX-00001', 'رقم مستند الخروج');
  eqStr(r.ok.in.no, 'CX-00001', 'رقم مستند الدخول');
  eq(a.docs.filter(function (d) { return d.no === 'CX-00001'; }).length, 1, 'الشركة الأم فيها CX-00001 مرتين');
  eq(b.docs.filter(function (d) { return d.no === 'CX-00001'; }).length, 1, 'الشركة التانية فيها CX-00001 مرتين');
});

/* ================= ٨) المستند المرحّل مايتعدلش — التعديل بعكس ================= */
section('٨) المستند المرحّل مايتعدلش، والتعديل لازم يكون بعكس');
t('٨-أ) مفيش عكس مرتين، ومفيش عكس مستند عليه مستندات أو ولاد', function () {
  var db = newDB();
  var grn = buy(db, 'i1', 100, 10);
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 10, price: 20, factor: 1 }]);
  var dn = deliver(db, so);
  var inv = invoice(db, so);
  GM.addReceipt(db, { partnerId: 'c1', amount: 50, accountId: 'a1', date: '2026-12-01', ref: inv.no, advance: true });
  /* فاتورة عليها تحصيل بالإيد */
  var r1 = GM.reverseDoc(db, inv.id, 'تجربة');
  ok(r1.error, 'فاتورة عليها تحصيل اتعكست — لازم ترفض');
  /* تسليم اتعملت عليه فاتورة */
  var r2 = GM.reverseDoc(db, dn.id, 'تجربة');
  ok(r2.error, 'تسليم عليه فاتورة اتعكس — لازم يرفض');
  /* أمر شراء اتستلم */
  var po = db.docs.filter(function (d) { return d.kind === 'purchase'; })[0];
  var r3 = GM.reverseDoc(db, po.id, 'تجربة');
  ok(r3.error, 'أمر شراء مستلم اتعكس — لازم يرفض ويطلب عكس الاستلام');
  /* عكس مرتين */
  var rc = GM.addReceipt(db, { partnerId: 'c1', amount: 10, accountId: 'a1', date: '2026-12-01', advance: true });
  ok(GM.reverseDoc(db, rc.id, 'أول عكس').ok, 'أول عكس فشل');
  var r4 = GM.reverseDoc(db, rc.id, 'تاني عكس');
  ok(r4.error, 'عكس تاني اتنفذ — لازم يرفض');
  /* الرصيد ماحصلش فيه تغيير من محاولات العكس الفاشلة */
  eq(GM.partnerBalance(db, 'c1'), 200 - 50, 'رصيد العميل بعد محاولات العكس الفاشلة');
  eq(GM.stockValueFor(db, 'i1'), 900, 'قيمة المخزون بعد محاولات العكس الفاشلة');
});

t('٨-ب) عكس المستند بيسجّل في السجل وبيعكس المستند المالي التلقائي بتاعه', function () {
  var db = newDB();
  var grn = buy(db, 'i1', 100, 10, { payMode: 'cash' });   /* دفع تلقائي ١٠٠٠ */
  var auto = db.docs.filter(function (d) { return d.auto; })[0];
  ok(auto, 'الدفع التلقائي ماتعملش');
  eq(GM.accountBalance(db, 'a1'), -1000, 'الخزنة بعد الاستلام الكاش');
  ok(GM.reverseDoc(db, grn.id, 'بضاعة راجعة').ok, 'عكس الاستلام فشل');
  eq(GM.accountBalance(db, 'a1'), 0, 'الخزنة بعد عكس الاستلام (الدفع التلقائي لازم يتعكس معاه)');
  ok(auto.reversed === true, 'الدفع التلقائي مش متعلّم كمعكوس');
  ok((db.audit || []).some(function (a) { return a.action === 'عكس تلقائي'; }), 'مفيش سطر عكس تلقائي في السجل');
});

/* ================= ٩) تكلفة الفاتورة المجمّدة ================= */
section('٩) تكلفة الفاتورة المجمّدة ماتتغيرش لما يحصل تسليم بعدها');
t('٩-أ) فاتورة ٥ وحدات بتكلفة ١٠ مايتغيرش ربحها بعد تسليم الـ٥ التانيين بتكلفة ٢٠', function () {
  var db = newDB();
  buy(db, 'i1', 5, 10);
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 10, price: 20, factor: 1 }]);
  var q1 = {}; q1[so.lines[0].id] = 5;
  deliver(db, so, q1);                                        /* ٥ بتكلفة ١٠ */
  var inv1 = invoice(db, so, q1);                             /* فاتورة ٥ × ٢٠ = ١٠٠ */
  eq(GM.coProfit(db).cogs, 50, 'تكلفة الفاتورة الأولى (٥ × ١٠)');
  buy(db, 'i1', 100, 20);                                     /* لوط جديد بتكلفة ٢٠ */
  var q2 = {}; q2[so.lines[0].id] = 5;
  deliver(db, so, q2);                                        /* التسليم التاني بتكلفة ٢٠ */
  eq(GM.coProfit(db).cogs, 50, 'تكلفة الفاتورة الأولى بعد التسليم التاني (لازم تفضل ٥٠)');
  eq(GM.coProfit(db).profit, 100 - 50, 'ربح الفاتورة الأولى (١٠٠ − ٥٠)');
});
t('٩-ب) وبعد فاتورة الـ٥ التانيين: إجمالي التكلفة ٥٠ + ١٠٠ = ١٥٠', function () {
  var db = newDB();
  buy(db, 'i1', 5, 10);
  var so = sell(db, 'c1', [{ itemId: 'i1', qty: 10, price: 20, factor: 1 }]);
  var q1 = {}; q1[so.lines[0].id] = 5;
  deliver(db, so, q1);
  invoice(db, so, q1);
  buy(db, 'i1', 100, 20);
  var q2 = {}; q2[so.lines[0].id] = 5;
  deliver(db, so, q2);
  invoice(db, so, q2);
  eq(GM.coProfit(db).revenue, 200, 'الإيراد (١٠ × ٢٠)');
  eq(GM.coProfit(db).cogs, 150, 'التكلفة (٥ × ١٠ + ٥ × ٢٠)');
  eq(GM.coProfit(db).profit, 50, 'الربح (٢٠٠ − ١٥٠)');
});

/* ================= ١٠) تحويل الوحدات مايغيّرش قيمة المخزون ================= */
section('١٠) تحويل الوحدات (كرتونة/قطعة) مايغيّرش قيمة المخزون');
t('١٠-أ) شراء بالكرتونة (١٢ قطعة) وبيع بالكرتونة: القيمة بالقطعة زي ما هي', function () {
  var db = newDB();
  db.items.push({ id: 'i3', code: 'C1', name: 'حامل بالكرتونة', unit: 'قطعة', buy: 120, price: 180, min: 0, cost: 0, cat: 'product', types: [], units: [{ name: 'كرتونة', per: 12, use: 'both' }], costRows: [] });
  var it = db.items.filter(function (x) { return x.id === 'i3'; })[0];
  eq(GM.factorFor(it, 'كرتونة'), 12, 'معامل الكرتونة');
  eq(GM.factorFor(it, 'قطعة'), 1, 'معامل القطعة');
  buy(db, 'i3', 10, 120, { unitName: 'كرتونة', factor: 12 });        /* ١٠ كراتين × ١٢٠ = ١٢٠٠ */
  eq(GM.physical(db, 'i3'), 120, 'الرصيد بالقطع');
  eq(GM.stockValueFor(db, 'i3'), 1200, 'قيمة المخزون بعد الشراء');
  eq(GM.avgCost(db, 'i3'), 10, 'متوسط تكلفة القطعة');
  var so = sell(db, 'c1', [{ itemId: 'i3', qty: 3, price: 180, unitName: 'كرتونة', factor: 12 }]);
  var dn = deliver(db, so);                                          /* ٣٦ قطعة */
  eq(GM.physical(db, 'i3'), 84, 'الرصيد بعد بيع ٣ كراتين');
  eq(GM.stockValueFor(db, 'i3'), 840, 'قيمة المخزون بعد البيع (٨٤ × ١٠)');
  eq(GM.stockValueFor(db, 'i3'), 1200 - 360, 'البيع ما عملش فرق في القيمة');
  var inv = invoice(db, so);
  eq(GM.docTotal(inv), 540, 'قيمة الفاتورة (٣ كراتين × ١٨٠)');
  eq(GM.coProfit(db).cogs, 360, 'تكلفة المبيعات (٣٦ × ١٠)');
});

t('١٠-ب) كرتونة سعرها مش بيتقسم على القطع بعدد صحيح: القيمة ماتتغيرش بالتقريب', function () {
  var db = newDB();
  db.items.push({ id: 'i4', code: 'D1', name: 'صنف ٧ قطع', unit: 'قطعة', buy: 100, price: 150, min: 0, cost: 0, cat: 'product', types: [], units: [{ name: 'كرتونة', per: 7, use: 'both' }], costRows: [] });
  buy(db, 'i4', 10, 100, { unitName: 'كرتونة', factor: 7 });        /* ٧٠ قطعة بـ١٠٠٠ */
  eq(GM.physical(db, 'i4'), 70, 'الرصيد بالقطع');
  eq(GM.stockValueFor(db, 'i4'), 1000, 'قيمة المخزون (١٠ كراتين × ١٠٠)');
  var so = sell(db, 'c1', [{ itemId: 'i4', qty: 3, price: 30, unitName: 'قطعة', factor: 1 }]);
  deliver(db, so);
  invoice(db, so);
  eq(GM.stockValueFor(db, 'i4'), 1000 - 300 / 7, 'قيمة المخزون بعد بيع ٣ قطع');
  eq(GM.physical(db, 'i4'), 67, 'الرصيد بعد بيع ٣ قطع');
  /* التكلفة المسجلة على التسليم بتتقرب لقرشين — الفرق المسموح قرشين */
  var cogs = GM.coProfit(db).cogs;
  ok(Math.abs(cogs - 300 / 7) <= 0.02, 'تكلفة المبيعات — المتوقع ' + (300 / 7).toFixed(4) + ' — الفعلي ' + cogs + ' (فرق أكبر من قرشين)');
});

/* ================= إضافي: ربح الفترة (لو النسخة فيها profitFor) ================= */
if (typeof GM.profitFor === 'function') {
  section('٤-هـ) ربح الفترة (profitFor) — إضافي');
  t('٤-هـ) profitFor بتقطع الربح بالفترة وباليوم', function () {
    var db = twoDays();
    var p1 = GM.profitFor(db, '2026-12-01', '2026-12-01');
    var p2 = GM.profitFor(db, '2026-12-02', '2026-12-02');
    var all = GM.profitFor(db, '2026-12-01', '2026-12-31');
    eq(p1.revenue, 200, 'إيراد يوم ١'); eq(p1.cogs, 100, 'تكلفة يوم ١');
    eq(p1.expenses, 50, 'مصاريف يوم ١'); eq(p1.profit, 50, 'ربح يوم ١');
    eq(p2.revenue, 60, 'إيراد يوم ٢'); eq(p2.cogs, 24, 'تكلفة يوم ٢');
    eq(p2.expenses, 20, 'مصاريف يوم ٢'); eq(p2.profit, 16, 'ربح يوم ٢');
    eq(all.revenue, 260, 'إيراد الفترة'); eq(all.profit, 66, 'ربح الفترة');
    eq(p1.profit + p2.profit, all.profit, 'مجموع الأيام = الفترة');
  });
} else {
  console.log('\n(النسخة دي مفيهاش profitFor — اختبار ربح الفترة اتجاهل)');
}

/* ================= الحصيلة ================= */
console.log('\n========================================');
console.log('ناجح: ' + pass + ' — فاشل: ' + fail + ' — الإجمالي: ' + (pass + fail));
if (fail) {
  console.log('\nالفاشل:');
  failed.forEach(function (f) { console.log(' ✗ ' + f.name); console.log('   ' + f.msg); });
}
process.exit(fail ? 1 : 0);
