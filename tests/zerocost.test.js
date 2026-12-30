/* GHONEIM METAL — تكلفة صفر ممنوع تعدّي في صمت
   أمر تشغيل من غير خامات ولا أجور، أو فاتورة لصنف تكلفته صفر: الربح بيطلع ١٠٠٪.
   المطلوب: البرنامج يوقف ويطلب تأكيد صريح، وميصحّحش أي رقم لوحده.
   تشغيل: node tests/zerocost.test.js */
var GM = require('../logic.js');
var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + '  ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }

function book() {
  var db = GM.emptyDB('2026-12-01');
  db.items = [
    { id: 'i1', code: 'D1', name: 'منتج تجريبي ١', unit: 'قطعة', cat: 'product', buy: 0, price: 300, cost: 0, types: [], units: [] },
    { id: 'raw', code: 'R1', name: 'حديد خام', unit: 'كجم', cat: 'product', buy: 60, price: 0, cost: 60, types: [], units: [] }
  ];
  db.partners = [{ id: 'p2', kind: 'customer', name: 'عميل' }, { id: 'p1', kind: 'supplier', name: 'مورد' }];
  db.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }];
  db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
  return db;
}

test('أمر تشغيل من غير خامات ولا أجور مايقفلش من غير تأكيد', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'i1', qty: 10, stages: [] });
  var r = GM.finishPR(db, pr.id);
  ok(r && r.needNoMatsOk, 'لازم يطلب تأكيد صريح');
  ok(pr.status !== 'done', 'الأمر مايتقفلش لوحده');
  ok(!(db.moves || []).some(function (m) { return m.docId === pr.id; }), 'مفيش حركة مخزون اتعملت');
});

test('وبعد التأكيد الصريح بيقفل بتكلفة صفر زي ما هو', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'i1', qty: 10, stages: [] });
  var r = GM.finishPR(db, pr.id, { allowNoMats: true });
  ok(r && r.ok, 'لازم يقفل بعد التأكيد');
  ok(pr.status === 'done', 'الأمر اتقفل');
});

test('أمر تشغيل بخامات حقيقية مايتوقفش', function () {
  var db = book();
  var po = GM.createPO(db, { partnerId: 'p1', lines: [{ itemId: 'raw', qty: 100, price: 60 }] });
  GM.receivePO(db, po.id);
  var pr = GM.createPR(db, { itemId: 'i1', qty: 10, mats: [{ itemId: 'raw', qty: 20 }], stages: [] });
  var r = GM.finishPR(db, pr.id);
  ok(r && r.ok, 'مفيش داعي لأي تأكيد لما فيه خامات');
});

test('فاتورة لصنف تكلفته صفر بتوقف وتطلب تأكيد', function () {
  var db = book();
  db.moves.push({ id: 'm1', itemId: 'i1', whId: 'w1', qty: 10, cost: 0, date: '2026-12-01', kind: 'in', docId: 'x', docNo: 'X' });
  var so = GM.createSO(db, { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 2, price: 300 }] });
  GM.deliverSO(db, so.id);
  var r = GM.invoiceSO(db, so.id);
  ok(r && r.needZeroCostOk && r.needZeroCostOk.length, 'لازم يطلب تأكيد على التكلفة الصفر');
  ok(!db.docs.some(function (d) { return d.kind === 'invoice'; }), 'مفيش فاتورة اتصدرت');
});

test('وبعد التأكيد الصريح بتصدر عادي', function () {
  var db = book();
  db.moves.push({ id: 'm1', itemId: 'i1', whId: 'w1', qty: 10, cost: 0, date: '2026-12-01', kind: 'in', docId: 'x', docNo: 'X' });
  var so = GM.createSO(db, { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 2, price: 300 }] });
  GM.deliverSO(db, so.id);
  var r = GM.invoiceSO(db, so.id, null, { allowZeroCost: true });
  ok(r && r.ok, 'لازم تصدر بعد التأكيد');
});

test('استلام بتكلفة صفر بيرجّع تنبيه بالأصناف', function () {
  var db = book();
  var po = GM.createPO(db, { partnerId: 'p1', lines: [{ itemId: 'i1', qty: 5, price: 0 }] });
  var g = GM.receivePO(db, po.id);
  ok(g && g.zeroCost && g.zeroCost.length === 1, 'لازم يرجّع اسم الصنف اللي تكلفته صفر');
});

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
