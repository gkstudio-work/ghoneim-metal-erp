/* المدراء في الشات: يفهموا السؤال، يردوا من أرقام الشركة، ومينفذوش أمر من غير تأكيد. */
var GM = require('../logic.js');
var T = require('../team.js');
var pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '  ' + e.message); } }
function ok(c, m) { if (!c) throw new Error(m || 'المتوقع صح'); }

function book() {
  var db = GM.emptyDB('2026-12-01');
  db.items = [{ id: 'i1', code: 'A', name: 'صنف', unit: 'قطعة', cat: 'product', price: 100, cost: 50, types: [], units: [] }];
  db.partners = [{ id: 'c1', kind: 'customer', name: 'عميل' }, { id: 's1', kind: 'supplier', name: 'مورد' }];
  db.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 1000 }, { id: 'a2', name: 'البنك', kind: 'bank', opening: 0 }];
  db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
  return db;
}

t('سؤال «معاك فلوس كام» بيرد برصيد الخزنة', function () {
  var db = book();
  var r = T.answer('finance', 'معاك فلوس كام', db);
  ok(/1,000/.test(r.text), 'لازم يذكر 1,000: ' + r.text);
  ok(!r.plan, 'سؤال مش أمر');
});

t('«صفر حساب الخزنة» مش بيرد بنفس جملة الرصيد', function () {
  var db = book();
  var a = T.answer('finance', 'معاك فلوس كام', db);
  var b = T.answer('finance', 'صفر حساب الخزنة', db);
  ok(a.text !== b.text, 'الردين لازم يختلفوا');
  ok(b.plan && b.plan.kind === 'transfer', 'لازم يعرض عملية تحويل');
  ok(/1,000/.test(b.plan.label), 'ملخص العملية فيه المبلغ');
});

t('«اسحب الفلوس اللي في الخزنة» بيطلب تأكيد ومش بينفذ', function () {
  var db = book();
  var before = db.docs.length;
  var r = T.answer('finance', 'اسحب الفلوس اللي في الخزنة', db);
  ok(r.confirm === true && r.plan, 'لازم يطلب تأكيد');
  ok(db.docs.length === before, 'مفيش تنفيذ قبل التأكيد');
});

t('التنفيذ بعد التأكيد بيسجل حركة باسم اللي طلب', function () {
  var db = book();
  var r = T.answer('finance', 'اسحب الفلوس اللي في الخزنة', db);
  var out = T.run(db, r.plan, 'منى المحاسبة');
  ok(out && out.ok, 'لازم ينفذ');
  ok(db.docs.some(function (d) { return d.kind === 'acctransfer'; }), 'اتعمل تحويل');
  ok(JSON.stringify(db.audit).indexOf('منى المحاسبة') >= 0, 'الاسم في السجل');
});

t('مصروف بمبلغ بيتعرض كملخّص وبعدها يتنفذ', function () {
  var db = book();
  var r = T.answer('finance', 'سجل مصروف ٢٥٠ جنيه', db);
  ok(r.plan && r.plan.kind === 'expense' && r.plan.amount === 250, 'المبلغ اتقرا صح');
  var out = T.run(db, r.plan, 'محاسب');
  ok(out.ok, 'اتنفذ');
});

t('سؤال مالوش علاقة: بيقول مش عارفة مش بيرد برد ثابت', function () {
  var db = book();
  var r = T.answer('finance', 'الجو عامل ايه النهاردة', db);
  ok(/مش عارفة/.test(r.text), 'لازم يقول مش عارفة');
});

t('كل المدراء بيفهموا مش بيردوا برد ثابت', function () {
  var db = book();
  ['acc', 'wh', 'hr', 'qc'].forEach(function (id) {
    var a = T.answer(id, 'السؤال الأول', db);
    var b = T.answer(id, 'سؤال تاني خالص', db);
    ok(a.text !== b.text || /مش عارفة/.test(a.text), id + ' بيرد بنفس الرد');
  });
});


t('حركة مالية من غير اسم حساب بتتسجل «مستخدم الجهاز» مش شرطة', function () {
  var db = book();
  var r = T.answer('finance', 'سجل مصروف 100 جنيه', db);
  T.run(db, r.plan, '');
  var line = JSON.stringify(db.audit);
  ok(line.indexOf('مستخدم الجهاز') >= 0, 'لازم يبان إنها من غير حساب');
  ok(line.indexOf('\u2014 |') < 0, 'مفيش شرطة مكان الاسم');
});

console.log('---');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
