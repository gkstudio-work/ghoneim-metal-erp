/* GM_AUDIT probe — فحص المدقق على حالات حقيقية بشكل بيانات الشاشات
   التشغيل:  node audit-probe.js /path/to/logic.js /path/to/audit.js
   كل حالة بتبني دفتر جديد من الصفر وتشغّل المدقق وتقول الفروق.
   "فرق كاذب" = المدقق بلّغ فرق والبرنامج نفسه (profitFor / partnerBalance) متوافق. */
'use strict';
var path = require('path');
var LOGIC = process.argv[2] || './logic.js';
var AUD = process.argv[3] || './audit.js';
var GM = require(path.resolve(LOGIC));
var AUDIT = require(path.resolve(AUD));

function newDB() {
  var d = GM.emptyDB('2026-12-01');
  d.meta.startDate = '2026-12-01';
  d.settings = { defaultPayMode: 'cash', autoAccount: 'a1', invPrefix: '', invStart: 1 };
  d.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }];
  d.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
  d.partners = [{ id: 'c1', name: 'عميل 1', kind: 'customer' }, { id: 's1', name: 'مورد 1', kind: 'supplier' }];
  d.items = [{ id: 'i1', name: 'صنف 1', unit: 'قطعة', buy: 10, price: 20, min: 0, cost: 10, cat: 'product', types: [], units: [], costRows: [] }];
  return d;
}
function must(r, l) { if (!r) throw new Error(l + ': مفيش نتيجة'); if (r.error) throw new Error(l + ': ' + r.error); return r.ok || r; }
function buy(d, q, p) {
  var po = must(GM.createPO(d, { partnerId: 's1', date: '2026-12-01', payMode: 'credit', lines: [{ itemId: 'i1', qty: q, price: p, factor: 1, unitName: '' }] }), 'شراء');
  return must(GM.receivePO(d, po.id, null), 'استلام');
}
function sale(d, qty, price, payMode) {
  var so = must(GM.createSO(d, { partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: qty, price: price }], payMode: payMode || 'credit' }), 'أمر بيع');
  must(GM.deliverSO(d, so.id, null), 'تسليم');
  must(GM.invoiceSO(d, so.id, null), 'فاتورة');
  return d;
}

var results = [];
function run(name, fn) {
  try {
    var d = fn();
    var r = AUDIT.run(d);
    var fails = r.checks.filter(function (c) { return !c.ok; });
    console.log('\n=== ' + name + '  →  ' + r.failed + '/' + r.total + ' فشل');
    fails.forEach(function (c) {
      console.log('  ✗ [' + c.id + '] ' + c.detail);
      c.bad.forEach(function (b) { console.log('      ' + JSON.stringify(b)); });
    });
    results.push([name, r.failed]);
  } catch (e) { console.log('\n=== ' + name + '  →  ERROR: ' + e.message); results.push([name, -1]); }
}

run('1) بيع عادي: شراء ١٠٠، بيع ٤٠، تسليم، فاتورة', function () { var d = newDB(); buy(d, 100, 10); return sale(d, 40, 20); });
run('2) فاتورة سطرها من غير cost (والتكلفة على سطر أمر البيع)', function () {
  var d = newDB(); buy(d, 100, 10); sale(d, 40, 20);
  d.docs.filter(function (x) { return x.kind === 'invoice'; })[0].lines.forEach(function (l) { delete l.cost; });
  return d;
});
run('3) فاتورة من غير تكلفة في أي مكان', function () {
  var d = newDB(); buy(d, 100, 10); sale(d, 40, 20);
  d.docs.filter(function (x) { return x.kind === 'invoice'; })[0].lines.forEach(function (l) { delete l.cost; });
  d.docs.filter(function (x) { return x.kind === 'sale'; })[0].lines.forEach(function (l) { delete l.cost; });
  return d;
});
run('4) مرتجع عميل', function () {
  var d = newDB(); buy(d, 100, 10); sale(d, 40, 20);
  must(GM.createReturn(d, { partnerId: 'c1', dir: 'in', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 1, price: 20 }] }), 'مرتجع');
  return d;
});
run('5) مرتجع لمورد', function () {
  var d = newDB(); buy(d, 100, 10);
  must(GM.createReturn(d, { partnerId: 's1', dir: 'out', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 2, price: 10 }] }), 'مرتجع مورد');
  return d;
});
run('6) جرد بالشكل الحقيقي بتاع الشاشة {counted}', function () {
  var d = newDB(); buy(d, 100, 10);
  must(GM.createStocktake(d, { whId: 'w1', lines: [{ itemId: 'i1', counted: 98 }] }), 'جرد');
  return d;
});
run('7) تحويل بين مخزنين', function () {
  var d = newDB(); d.whs.push({ id: 'w2', name: 'مخزن 2' }); buy(d, 100, 10);
  must(GM.createTransfer(d, { fromWh: 'w1', toWh: 'w2', lines: [{ itemId: 'i1', qty: 4 }] }), 'تحويل');
  return d;
});
run('8) مصروف معكوس', function () {
  var d = newDB(); var ex = GM.addExpense(d, { amount: 250, cat: '', accountId: 'a1' });
  must(GM.reverseDoc(d, ex.id, ''), 'عكس'); return d;
});
run('9) مستند إيراد', function () { var d = newDB(); GM.addIncome(d, { amount: 300, accountId: 'a1', date: '2026-12-01' }); return d; });
run('10) فاتورة كاش + تحصيل تلقائي', function () { var d = newDB(); buy(d, 100, 10); return sale(d, 40, 20, 'cash'); });
run('11) بيع بالكرتونة (١٢)', function () {
  var d = newDB(); d.items[0].units = [{ name: 'كرتونة', factor: 12, price: 240 }];
  var po = must(GM.createPO(d, { partnerId: 's1', date: '2026-12-01', payMode: 'credit', lines: [{ itemId: 'i1', qty: 5, price: 120, factor: 12, unitName: 'كرتونة' }] }), 'شراء');
  must(GM.receivePO(d, po.id, null), 'استلام');
  var so = must(GM.createSO(d, { partnerId: 'c1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 2, price: 240, factor: 12, unitName: 'كرتونة' }], payMode: 'credit' }), 'بيع');
  must(GM.deliverSO(d, so.id, null), 'تسليم'); must(GM.invoiceSO(d, so.id, null), 'فاتورة');
  return d;
});
run('12) تالف (whId صح)', function () {
  var d = newDB(); buy(d, 100, 10);
  must(GM.createDamage(d, { whId: 'w1', lines: [{ itemId: 'i1', qty: 2, price: 10 }], date: '2026-12-01' }), 'تالف');
  return d;
});
run('13) رصيد افتتاحي خزنة', function () { var d = newDB(); must(GM.addOpening(d, { accountId: 'a1', amount: 5000, date: '2026-12-01' }), 'افتتاحي'); return d; });
run('14) تحصيل جزئي', function () {
  var d = newDB(); buy(d, 100, 10); sale(d, 40, 20);
  var inv = d.docs.filter(function (x) { return x.kind === 'invoice'; })[0];
  must(GM.addReceipt(d, { partnerId: 'c1', amount: 300, accountId: 'a1', date: '2026-12-01', ref: inv.no }), 'تحصيل');
  return d;
});
run('15) دفتر فاضي', function () { return newDB(); });

console.log('\n--- الملخص');
var bad = 0;
results.forEach(function (r) {
  if (r[1] !== 0) bad++;
  console.log((r[1] === 0 ? 'سليم    ' : (r[1] === -1 ? 'خطأ     ' : 'فرق كاذب')) + '  ' + r[0]);
});
console.log('\nحالات فيها بلاغات: ' + bad + ' من ' + results.length);
