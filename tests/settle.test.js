/* تحصيل تلقائي: مايفشلش في صمت. سيناريو الـQA — عميل عنده رصيد داين من مرتجع
   (هنا دفعة مقدمة 600 بنفس الأثر المحاسبي) وبعدها فاتورة نقدية 600.
   Run: node tests/settle.test.js */
var GM = require('../logic.js');
var pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) pass++; else { fail++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); } }
function db0() {
  var db = GM.emptyDB('2026-01-01');
  db.items.push({ id: 'i1', code: 'X', name: 'صنف', unit: 'قطعة', price: 50, min: 0, cost: 0, cat: 'product', types: [] });
  db.partners.push({ id: 's1', kind: 'supplier', name: 'مورد' });
  db.partners.push({ id: 'c1', kind: 'customer', name: 'عميل' });
  db.settings = { defaultPayMode: 'cash', autoAccount: db.accounts[0].id };
  db.accounts[0].opening = 100000;
  var po = GM.createPO(db, { date: '2026-01-02', partnerId: 's1', lines: [{ itemId: 'i1', qty: 100, price: 20, factor: 1 }] });
  GM.receivePO(db, po.id, {});
  return db;
}
function cashInvoice(db, qty, price) {
  var so = GM.createSO(db, { date: '2026-01-03', partnerId: 'c1', lines: [{ itemId: 'i1', qty: qty, price: price, factor: 1 }] });
  GM.deliverSO(db, so.id);
  var r = GM.invoiceSO(db, so.id);
  if (r.error) throw new Error('invoiceSO: ' + r.error);
  return r.ok;
}
var acc = function (db) { return GM.accountBalance(db, db.settings.autoAccount); };

/* A — عميل عنده رصيد داين 600 من مرتجع: الفاتورة النقدية بتتحصّل كاش بالكامل،
   والرصيد الداين بيتكتب على المستند إنه لسه مستحق — مش فشل صامت ومش كاش وهمي */
(function () {
  var db = db0(), a0 = acc(db);
  GM.addReceipt(db, { partnerId: 'c1', amount: 600, accountId: db.settings.autoAccount, advance: true, date: '2026-01-03' });
  var a1 = acc(db);
  var inv = cashInvoice(db, 12, 50);
  ok(!!inv.autoPayId, 'A: التحصيل التلقائي اتولد مع وجود رصيد داين', 'autoPayId=' + inv.autoPayId);
  ok(!inv.settleError, 'A: مفيش رفض صامت', inv.settleError);
  ok(/رصيد داين 600/.test(String(inv.settleNote || '')), 'A: المذكرة بتقول الرصيد الداين لسه مستحق', inv.settleNote);
  ok(Math.abs((acc(db) - a1) - 600) < 0.005, 'A: الخزنة زادت 600 (الكاش اللي اتقبض)', acc(db) - a1);
  ok(Math.abs(GM.partnerBalance(db, 'c1') + 600) < 0.005, 'A: الرصيد الداين 600 لسه للعميل', GM.partnerBalance(db, 'c1'));
})();

/* B — رصيد داين 200: التحصيل الكامل 600 والمذكرة بتوضح الـ200 */
(function () {
  var db = db0();
  GM.addReceipt(db, { partnerId: 'c1', amount: 200, accountId: db.settings.autoAccount, advance: true, date: '2026-01-03' });
  var before = acc(db);
  var inv = cashInvoice(db, 12, 50);
  ok(!!inv.autoPayId, 'B: فيه تحصيل تلقائي', 'autoPayId=' + inv.autoPayId);
  ok(!inv.settleError, 'B: مفيش خطأ', inv.settleError);
  ok(/200/.test(String(inv.settleNote || '')), 'B: المذكرة بتذكر 200', inv.settleNote);
  ok(Math.abs((acc(db) - before) - 600) < 0.005, 'B: الخزنة زادت 600 بالظبط', acc(db) - before);
})();

/* C — مفيش رصيد داين: التحصيل التلقائي الكامل زي الأول */
(function () {
  var db = db0();
  var before = acc(db);
  var inv = cashInvoice(db, 12, 50);
  ok(!!inv.autoPayId, 'C: التحصيل التلقائي الكامل شغال', 'autoPayId=' + inv.autoPayId);
  ok(!inv.settleError && !inv.settleNote, 'C: مفيش تنبيهات', (inv.settleError || '') + (inv.settleNote || ''));
  ok(Math.abs((acc(db) - before) - 600) < 0.005, 'C: الخزنة زادت 600', acc(db) - before);
  ok(!GM.autoSettle(db, inv), 'C: مفيش ترحيل مزدوج لو اتنادى تاني');
})();

/* D — مفيش خزنة متحددة: رسالة مش سكوت */
(function () {
  var db = db0();
  db.accounts.length = 0;  /* شركة من غير خزنة */
  var inv = cashInvoice(db, 12, 50);
  ok(!inv.autoPayId && !!inv.settleError, 'D: مفيش خزنة → سبب واضح', inv.settleError);
})();


/* E — رصيد داين أكبر من الفاتورة: التحصيل كامل والمذكرة بتذكر الرصيد كله */
(function () {
  var db = db0();
  GM.addReceipt(db, { partnerId: 'c1', amount: 1200, accountId: db.settings.autoAccount, advance: true, date: '2026-01-03' });
  var before = acc(db);
  var inv = cashInvoice(db, 12, 50);
  ok(!!inv.autoPayId, 'E: تحصيل تلقائي رغم رصيد داين أكبر من الفاتورة', inv.autoPayId);
  ok(/1,200|1200/.test(String(inv.settleNote || '')), 'E: المذكرة بتذكر الرصيد الداين 1,200', inv.settleNote);
  ok(Math.abs((acc(db) - before) - 600) < 0.005, 'E: الخزنة زادت 600 بس', acc(db) - before);
})();

console.log((fail ? '✗ ' : '✓ ') + pass + ' نجح، ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
