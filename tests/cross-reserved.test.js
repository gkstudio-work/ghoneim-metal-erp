/* GHONEIM METAL — النقل بين الشركات بيتحقق من المتاح مش من الفعلي
   التحويل كان بيبص على الرصيد الفعلي بس، فممكن يعتمد نقل كمية محجوزة لأمر بيع
   مفتوح، وبعد كده أمر البيع مايلاقيش بضاعة يسلمها.
   الاختبار: النقل مابيعديش لو الكمية أكبر من المتاح (الفعلي − المحجوز)،
   وبيعدّي لو الكمية في حدود المتاح، ومابيسيبش أي أثر لما يترفض.
   تشغيل: node tests/cross-reserved.test.js */
var GM = require('../logic.js');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) { if (Math.abs(Number(a) - Number(b)) > 1e-6) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b); }

function book() {
  var db = GM.emptyDB('2026-12-01');
  db.meta.startDate = '2026-12-01';
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  db.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }];
  db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
  db.items = [{ id: 'i1', code: 'I1', name: 'حديد خام', unit: 'كجم', cat: 'product', buy: 60, price: 0, cost: 0, types: [], units: [] }];
  db.partners = [{ id: 's1', kind: 'supplier', name: 'مورد' }, { id: 'c1', kind: 'customer', name: 'عميل' }];
  var po = GM.createPO(db, { partnerId: 's1', date: '2026-12-01', lines: [{ itemId: 'i1', qty: 100, price: 60 }] });
  GM.receivePO(db, po.id, null);
  return db;
}
function dest() {
  var db = GM.emptyDB('2026-12-01');
  db.items = []; db.docs = []; db.moves = [];
  return db;
}
function reserve(db, qty) {
  var so = GM.createSO(db, { partnerId: 'c1', date: '2026-12-01', payMode: 'credit', lines: [{ itemId: 'i1', qty: qty, price: 100 }] });
  if (!so || so.error) throw new Error('أمر البيع فشل: ' + (so && so.error));
  return so;
}

test('النقل بيرفض الكمية المحجوزة لأمر بيع مفتوح', function () {
  var src = book(), dst = dest();
  reserve(src, 60);
  eq(GM.physical(src, 'i1'), 100, 'الرصيد الفعلي');
  eq(GM.available(src, 'i1'), 40, 'المتاح');
  var r = GM.crossTransfer(src, dst, { itemId: 'i1', qty: 50, fromId: 'A', toId: 'B' });
  ok(r && r.error, 'النقل عدّى رغم إن الكمية أكبر من المتاح');
});

test('رسالة الرفض بتقول المحجوز والمتاح بالأرقام', function () {
  var src = book(), dst = dest();
  reserve(src, 60);
  var r = GM.crossTransfer(src, dst, { itemId: 'i1', qty: 50, fromId: 'A', toId: 'B' });
  var m = (r && r.error) || '';
  ok(m.indexOf('60') >= 0, 'الرسالة مذكرتش المحجوز: ' + m);
  ok(m.indexOf('40') >= 0, 'الرسالة مذكرتش المتاح: ' + m);
  ok(m.indexOf('50') >= 0, 'الرسالة مذكرتش المطلوب: ' + m);
});

test('الرفض مابيسيبش أي أثر في الشركتين', function () {
  var src = book(), dst = dest();
  reserve(src, 60);
  var docsBefore = src.docs.length, movesBefore = src.moves.length, seqBefore = JSON.stringify(src.seq);
  GM.crossTransfer(src, dst, { itemId: 'i1', qty: 50, fromId: 'A', toId: 'B' });
  eq(GM.physical(src, 'i1'), 100, 'الرصيد اتغير');
  eq(src.docs.length, docsBefore, 'اتعمل مستند');
  eq(src.moves.length, movesBefore, 'اتعملت حركة');
  ok(JSON.stringify(src.seq) === seqBefore, 'الرفض استهلك رقم مستند');
  eq(dst.docs.length, 0, 'الشركة التانية فيها مستند');
});

test('النقل بيعدّي بالكمية المتاحة بالظبط', function () {
  var src = book(), dst = dest();
  reserve(src, 60);
  var r = GM.crossTransfer(src, dst, { itemId: 'i1', qty: 40, fromId: 'A', toId: 'B' });
  ok(r && r.ok, 'النقل بالمتاح فشل: ' + (r && r.error));
  eq(GM.physical(src, 'i1'), 60, 'الرصيد بعد النقل');
  eq(GM.physical(dst, r.ok.dstItemId), 40, 'الرصيد في الشركة التانية');
});

test('من غير حجز النقل شغال زي الأول', function () {
  var src = book(), dst = dest();
  var r = GM.crossTransfer(src, dst, { itemId: 'i1', qty: 50, fromId: 'A', toId: 'B' });
  ok(r && r.ok, 'النقل من غير حجز فشل: ' + (r && r.error));
  eq(GM.physical(src, 'i1'), 50, 'الرصيد بعد النقل');
});

test('بعد التسليم الكامل الحجز بيتفك والنقل بيعدّي', function () {
  var src = book(), dst = dest();
  var so = reserve(src, 60);
  var dn = GM.deliverSO(src, so.id, null);
  ok(!dn.error, 'التسليم فشل: ' + (dn && dn.error));
  eq(GM.available(src, 'i1'), 40, 'المتاح بعد التسليم');
  var r = GM.crossTransfer(src, dst, { itemId: 'i1', qty: 40, fromId: 'A', toId: 'B' });
  ok(r && r.ok, 'النقل بعد التسليم فشل: ' + (r && r.error));
});

console.log('  النتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
