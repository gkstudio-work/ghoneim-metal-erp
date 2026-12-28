/* GHONEIM METAL — أمر التشغيل بيصرف خاماته
   أمر التشغيل كان بيدخّل المنتج الناتج من غير ما يخرّج الخامة اللي اتصنع منها،
   فمخزون الخامة ماكانش بيتحركش خالص وتكلفة المواد كانت رقم مكتوب بالإيد.
   الاختبار: الخامات بتتصرف بلوطاتها (FIFO)، تكلفتها الحقيقية هي تكلفة الأمر،
   والأمر مابيقفلش لو الخامات مش كفاية.
   تشغيل: node tests/production-materials.test.js */
var GM = require('../logic.js');
var AUDIT = require('../audit.js');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) { if (Math.abs(Number(a) - Number(b)) > 1e-6) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b); }

/* دفتر: خامة (حديد خام) ومنتج (حامل أواني) */
function book(lots) {
  var db = GM.emptyDB('2026-12-01');
  db.items = [
    { id: 'raw', code: 'R', name: 'حديد خام', unit: 'كجم', cat: 'product', buy: 60, price: 0, cost: 0, types: [], units: [] },
    { id: 'fin', code: 'F', name: 'حامل أواني', unit: 'قطعة', cat: 'product', buy: 0, price: 120, cost: 0, types: [], units: [] }
  ];
  db.partners = [{ id: 'sup', kind: 'supplier', name: 'مورد' }];
  (lots || [{ qty: 50, price: 60 }]).forEach(function (l) {
    var po = GM.createPO(db, { partnerId: 'sup', lines: [{ itemId: 'raw', qty: l.qty, price: l.price }] });
    GM.receivePO(db, po.id);
  });
  return db;
}
function movesOf(db, docId, itemId) {
  return db.moves.filter(function (m) { return m.docId === docId && m.itemId === itemId; })
    .reduce(function (s, m) { return s + (Number(m.qty) || 0); }, 0);
}
function movesCheck(r) { return r.checks.filter(function (c) { return c.id === 'moves'; })[0] || { ok: null, bad: [] }; }

test('الخامة بتتصرف من المخزن وقت إنهاء الأمر', function () {
  var db = book();
  eq(GM.physical(db, 'raw'), 50, 'الخامة قبل التشغيل');
  var pr = GM.createPR(db, { itemId: 'fin', qty: 80, mats: [{ itemId: 'raw', qty: 10 }],
    stages: [{ name: 'تشطيب', worker: 'ورشة', pieces: 80, rate: 18.75 }] });
  var r = GM.finishPR(db, pr.id);
  ok(!r.error, 'الإنهاء فشل: ' + r.error);
  eq(GM.physical(db, 'raw'), 40, 'الخامة بعد التشغيل');
  eq(movesOf(db, pr.id, 'raw'), -10, 'حركة الخامة على أمر التشغيل');
  eq(movesOf(db, pr.id, 'fin'), 80, 'حركة المنتج');
});

test('تكلفة المواد بقت من اللوطات الحقيقية مش رقم مكتوب', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 80, mats: [{ itemId: 'raw', qty: 10 }],
    stages: [{ name: 'تشطيب', worker: 'ورشة', pieces: 80, rate: 18.75 }] });
  GM.finishPR(db, pr.id);
  eq(pr.materials, 600, 'تكلفة المواد (10 × 60)');
  eq(pr.unitCost, 26.25, 'تكلفة الوحدة = (600 + 1500) ÷ 80');
  eq(GM.avgCost(db, 'fin'), 26.25, 'متوسط تكلفة المنتج');
});

test('FIFO: بتصرف من أقدم لوط الأول', function () {
  var db = book([{ qty: 10, price: 60 }, { qty: 10, price: 70 }]);
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, mats: [{ itemId: 'raw', qty: 15 }], stages: [] });
  GM.finishPR(db, pr.id);
  eq(pr.materials, 950, 'تكلفة 15 كجم: 10×60 + 5×70');
  eq(GM.physical(db, 'raw'), 5, 'الباقي من الخامة');
});

test('الخامات مش كفاية: الأمر مابيقفلش ومفيش أي حركة', function () {
  var db = book([{ qty: 5, price: 60 }]);
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, mats: [{ itemId: 'raw', qty: 8 }], stages: [] });
  var r = GM.finishPR(db, pr.id);
  ok(r.error, 'المفروض يرفض');
  ok(r.error.indexOf('حديد خام') >= 0, 'الرسالة لازم تسمّي الصنف: ' + r.error);
  eq(db.moves.length, 1, 'مفيش حركة جديدة (بس حركة الاستلام)');
  eq(pr.status, 'open', 'الأمر لسه مفتوح');
});

test('أمر من غير خامات: زي ما كان بالظبط', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, materials: 500, stages: [{ name: 'تشطيب', worker: 'و', pieces: 10, rate: 10 }] });
  GM.finishPR(db, pr.id);
  eq(GM.physical(db, 'raw'), 50, 'الخامة مالمستهاش');
  eq(pr.unitCost, 60, '(500 + 100) ÷ 10');
  eq(db.moves.filter(function (m) { return m.itemId === 'raw'; }).length, 1, 'حركة الخامة الوحيدة هي الاستلام');
});

test('عكس أمر التشغيل بيرجّع الخامة ويشيل المنتج', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 80, mats: [{ itemId: 'raw', qty: 10 }], stages: [] });
  GM.finishPR(db, pr.id);
  eq(GM.physical(db, 'raw'), 40, 'قبل العكس');
  var r = GM.reverseDoc(db, pr.id, 'غلط في الكمية');
  ok(!r.error, 'العكس فشل: ' + r.error);
  eq(GM.physical(db, 'raw'), 50, 'الخامة رجعت');
  eq(GM.physical(db, 'fin'), 0, 'المنتج اتشال');
});

test('المدقق بيعتبر خامات الأمر جزء من المستند (مفيش فرق كذّاب)', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 80, mats: [{ itemId: 'raw', qty: 10 }], stages: [] });
  GM.finishPR(db, pr.id);
  var c = movesCheck(AUDIT.run(db));
  ok(c.ok === true, 'المدقق علّم فرق: ' + JSON.stringify((c.bad || []).slice(0, 3)));
});

test('لو الحركة اتصرفت غلط، المدقق لسه بيمسكها', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 80, mats: [{ itemId: 'raw', qty: 10 }], stages: [] });
  GM.finishPR(db, pr.id);
  db.moves.push({ id: 'x', docId: pr.id, itemId: 'raw', whId: 'w1', qty: -2, cost: 60, date: pr.date, kind: 'production' });
  ok(movesCheck(AUDIT.run(db)).ok === false, 'المفروض يمسك 2 كجم زيادة');
});

test('خامات غلط في الإنشاء بتتخطى (كمية صفر أو نفس المنتج)', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, mats: [{ itemId: 'raw', qty: 0 }, { itemId: 'fin', qty: 5 }, { itemId: 'raw', qty: 3 }, { itemId: 'raw', qty: 2 }], stages: [] });
  eq(pr.mats.length, 1, 'لازم يفضل سطر واحد للخامة');
  eq(pr.mats[0].qty, 5, 'والكميات تتجمع');
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) process.exit(1);
