/* GHONEIM METAL — شاشة أمر التشغيل: خامات من المخزن بدل رقم مواد مكتوب بالإيد
   الشاشة بقالها سطور خامات (صنف + كمية) وبتصرفهم من المخزن بتكلفة لوطاتهم،
   ومفيش خانة «تكلفة مواد» مكتوبة بالإيد، والمدقق بيمسك أي أمر اتقفل من غير خامات.
   تشغيل: node tests/production-screen.test.js */
var GM = require('../logic.js');
var AUDIT = require('../audit.js');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) { if (Math.abs(Number(a) - Number(b)) > 1e-6) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b); }
function check(r, id) { return r.checks.filter(function (c) { return c.id === id; })[0] || { ok: null, bad: [] }; }

/* أرقام المسألة اللي في التقرير: خام ٢٠ × ١٠٠ = ٢٠٠٠، أمر ١٠ قطع، عمالة ٢٠٠ */
function book() {
  var db = GM.emptyDB('2026-12-01');
  db.items = [
    { id: 'raw', code: 'R', name: 'حديد خام', unit: 'كجم', cat: 'product', buy: 100, price: 0, cost: 0, types: [], units: [] },
    { id: 'fin', code: 'F', name: 'حامل أواني', unit: 'قطعة', cat: 'product', buy: 0, price: 120, cost: 0, types: [], units: [] }
  ];
  db.partners = [{ id: 'sup', kind: 'supplier', name: 'مورد' }];
  var po = GM.createPO(db, { partnerId: 'sup', lines: [{ itemId: 'raw', qty: 20, price: 100 }] });
  GM.receivePO(db, po.id);
  return db;
}

test('المسألة بالأرقام: خام ٢٠×١٠٠ ← أمر ١٠ قطع بيصرف ١٠ خام + ٢٠٠ عمالة', function () {
  var db = book();
  eq(GM.physical(db, 'raw'), 20, 'الخام قبل التشغيل');
  eq(GM.stockValue(db), 2000, 'قيمة المخزون قبل التشغيل (٢٠ × ١٠٠)');

  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, mats: [{ itemId: 'raw', qty: 10 }],
    stages: [{ name: 'تشطيب', worker: 'ورشة', pieces: 10, rate: 20 }] });
  var r = GM.finishPR(db, pr.id);
  ok(!r.error, 'الإنهاء فشل: ' + r.error);

  eq(GM.physical(db, 'raw'), 10, 'الخام بعد التشغيل');
  eq(GM.stockValueFor(db, 'raw'), 1000, 'قيمة الخام الباقي (١٠ × ١٠٠)');
  eq(GM.physical(db, 'fin'), 10, 'المنتج التام');
  eq(pr.materials, 1000, 'تكلفة المواد من اللوطات (١٠ × ١٠٠)');
  eq(GM.labourTotal(pr), 200, 'العمالة (١٠ × ٢٠)');
  eq(pr.unitCost, 120, 'تكلفة الوحدة (١٠٠٠ + ٢٠٠) ÷ ١٠');
  eq(GM.stockValueFor(db, 'fin'), 1200, 'قيمة المنتج (١٠ × ١٢٠)');
  eq(GM.stockValue(db), 2200, 'قيمة المخزون بعد التشغيل (١٠٠٠ + ١٢٠٠)');
  eq(GM.stockValue(db) - 2000, 200, 'الزيادة الوحيدة في قيمة المخزون = العمالة ٢٠٠');
});

test('المدقق بيمسك أمر تشغيل اتقفل من غير أي خامات', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, stages: [{ name: 'تشطيب', pieces: 10, rate: 20 }] });
  eq(pr.mats.length, 0, 'الأمر من غير خامات');
  GM.finishPR(db, pr.id);
  var c = check(AUDIT.run(db), 'prmats');
  ok(c.ok === false, 'المفروض المدقق يمسك الأمر');
  ok(JSON.stringify(c.bad).indexOf(pr.no) >= 0, 'رقم الأمر لازم يبقى مذكور: ' + JSON.stringify(c.bad));
});

test('المدقق ساكت لما الأمر بيسجل خاماته', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, mats: [{ itemId: 'raw', qty: 10 }], stages: [] });
  GM.finishPR(db, pr.id);
  ok(check(AUDIT.run(db), 'prmats').ok === true, 'المفروض يعدّي: ' + JSON.stringify(check(AUDIT.run(db), 'prmats').bad));
});

test('المدقق مابيحسبش الأمر المفتوح ولا المعكوس', function () {
  var db = book();
  var open = GM.createPR(db, { itemId: 'fin', qty: 5, stages: [] });
  ok(check(AUDIT.run(db), 'prmats').ok === true, 'الأمر المفتوح مش خطأ');
  /* الإقفال بتكلفة صفر محتاج تأكيد صريح من المستخدم (حارس التكلفة الصفر) */
  var blocked = GM.finishPR(db, open.id);
  ok(blocked && blocked.needNoMatsOk, 'الإقفال من غير تأكيد لازم يتوقف');
  ok(open.status !== 'done', 'الأمر مايتقفلش من غير تأكيد');
  GM.finishPR(db, open.id, { allowNoMats: true });
  ok(open.status === 'done', 'الأمر اتقفل بعد التأكيد');
  ok(check(AUDIT.run(db), 'prmats').ok === false, 'بعد الإقفال بقى خطأ');
  GM.reverseDoc(db, open.id, 'اتعمل بالغلط');
  ok(check(AUDIT.run(db), 'prmats').ok === true, 'بعد العكس مابقاش خطأ');
});

test('إضافة خامات لأمر مفتوح قبل الإنهاء (بدل كتابة رقم مواد)', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, stages: [{ pieces: 10, rate: 20 }] });
  var r = GM.addPRMats(db, pr.id, [{ itemId: 'raw', qty: 6 }, { itemId: 'raw', qty: 4 }, { itemId: 'fin', qty: 3 }, { itemId: 'raw', qty: 0 }]);
  ok(!r.error, 'إضافة الخامات فشلت: ' + r.error);
  eq(pr.mats.length, 1, 'سطر واحد للخامة (الكميات بتتجمع والمنتج نفسه بيتخطى)');
  eq(pr.mats[0].qty, 10, '١٠ كجم');
  GM.finishPR(db, pr.id);
  eq(pr.materials, 1000, 'التكلفة من اللوطات');
  eq(pr.unitCost, 120, 'تكلفة الوحدة');
});

test('أمر مقفول: الخامات مابتتعدلش عليه', function () {
  var db = book();
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, mats: [{ itemId: 'raw', qty: 10 }], stages: [] });
  GM.finishPR(db, pr.id);
  var r = GM.addPRMats(db, pr.id, [{ itemId: 'raw', qty: 5 }]);
  ok(r.error, 'المفروض يرفض تعديل أمر مقفول');
  eq(pr.mats[0].qty, 10, 'الخامات زي ما هي');
});

test('معاينة تكلفة الشاشة = تكلفة الإنهاء بالظبط (نفس دالة اللوطات)', function () {
  var db = book();
  var fp = GM.fifoPortions(db, 'raw', 10, 'w1');
  eq(fp.total, 1000, 'معاينة ١٠ كجم');
  var pr = GM.createPR(db, { itemId: 'fin', qty: 10, mats: [{ itemId: 'raw', qty: 10 }], stages: [] });
  GM.finishPR(db, pr.id);
  eq(pr.materials, fp.total, 'اللي اتصرف = اللي اتوقعته الشاشة');
});

test('الأمر المفتوح بيعرض تكلفة خاماته من اللوطات قبل الإنهاء (مش «—»)', function () {
  var db = GM.emptyDB('2026-12-01');
  db.items = [
    { id: 'a', name: 'دهان أسود', unit: 'كجم', cat: 'product', buy: 80, price: 0, cost: 0, types: [], units: [] },
    { id: 'b', name: 'حديد خام', unit: 'كجم', cat: 'product', buy: 100, price: 0, cost: 0, types: [], units: [] },
    { id: 'c', name: 'مسامير', unit: 'كجم', cat: 'product', buy: 50, price: 0, cost: 0, types: [], units: [] },
    { id: 'fin', name: 'حامل أواني', unit: 'قطعة', cat: 'product', buy: 0, price: 120, cost: 0, types: [], units: [] }
  ];
  db.partners = [{ id: 'sup', kind: 'supplier', name: 'مورد' }];
  var po = GM.createPO(db, { partnerId: 'sup', lines: [{ itemId: 'a', qty: 10, price: 80 }, { itemId: 'b', qty: 20, price: 100 }, { itemId: 'c', qty: 5, price: 50 }] });
  GM.receivePO(db, po.id);

  var pr = GM.createPR(db, { itemId: 'fin', qty: 12, stages: [{ name: 'تشطيب', pieces: 12, rate: 25 }, { name: 'مرحلة', pieces: 12, rate: 5 }],
    mats: [{ itemId: 'a', qty: 6 }, { itemId: 'b', qty: 4 }, { itemId: 'c', qty: 2 }] });
  /* الأمر لسه مفتوح: المواد مالهاش رقم مثبت، بس المتوقع من اللوطات = ٦×٨٠ + ٤×١٠٠ + ٢×٥٠ */
  eq(pr.materials, 0, 'المستند المفتوح مالوش رقم مواد مثبت');
  eq(GM.prMatsCost(db, pr), 980, 'المتوقع من اللوطات');
  eq(GM.prMatsCost(db, pr) + GM.labourTotal(pr), 1340, 'الإجمالي = مواد + عمالة (٣٦٠)');
  eq((GM.prMatsCost(db, pr) + GM.labourTotal(pr)) / pr.qty, 111.66666666666667, 'تكلفة الوحدة');

  GM.finishPR(db, pr.id);
  eq(pr.materials, 980, 'بعد الإنهاء الرقم اتثبت على المستند بنفس القيمة');
  eq(pr.unitCost, 1340 / 12, 'تكلفة الوحدة المثبتة');
  eq(GM.physical(db, 'a'), 4, 'دهان: ١٠ − ٦');
  eq(GM.physical(db, 'b'), 16, 'حديد: ٢٠ − ٤');
  eq(GM.physical(db, 'c'), 3, 'مسامير: ٥ − ٢');
  ok(check(AUDIT.run(db), 'prmats').ok === true, 'المدقق بيعدّي الأمر لأنه سجّل خاماته');
});

test('المدقق كان هيمسك الأمر ده لو الخامات ضاعت وقت الحفظ', function () {
  var db = GM.emptyDB('2026-12-01');
  db.items = [
    { id: 'a', name: 'دهان أسود', unit: 'كجم', cat: 'product', buy: 80, price: 0, cost: 0, types: [], units: [] },
    { id: 'fin', name: 'حامل أواني', unit: 'قطعة', cat: 'product', buy: 0, price: 120, cost: 0, types: [], units: [] }
  ];
  db.partners = [{ id: 'sup', kind: 'supplier', name: 'مورد' }];
  var po = GM.createPO(db, { partnerId: 'sup', lines: [{ itemId: 'a', qty: 10, price: 80 }] });
  GM.receivePO(db, po.id);
  var pr = GM.createPR(db, { itemId: 'fin', qty: 12, stages: [{ pieces: 12, rate: 30 }], mats: [{ itemId: 'a', qty: 6 }] });
  /* نحاكي عيب «الخامات بتضيع وقت الحفظ»: المستند من غير خامات */
  pr.mats = [];
  GM.finishPR(db, pr.id);
  var c = check(AUDIT.run(db), 'prmats');
  ok(c.ok === false, 'المفروض المدقق يمسك الأمر');
  ok(JSON.stringify(c.bad).indexOf(pr.no) >= 0, 'ورقم الأمر مذكور');
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) process.exit(1);
