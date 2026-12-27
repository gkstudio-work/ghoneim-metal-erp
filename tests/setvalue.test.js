/* GHONEIM METAL — قيمة سطر الصنف: الطقم مايتحسبش مرتين
   العيب اللي الاختبار ده بيمسكه: سطر الطقم كان بيضرب الكمية في التكلفة،
   ومكوّناته محسوبة في سطورها كمان، فمجموع عمود «القيمة» يطلع أكبر من قيمة المخزون.
   المثال اللي اتقال: حديد 10×100 = 1000 + مسامير 10×50 = 500 = 1500،
   والطقم 2 حديد + 1 مسمار و5 أطقم، فكان السطر بيعرض 5×250 = 1250 والمجموع 2750.
   تشغيل: node tests/setvalue.test.js */
var GM = require('../logic.js');

var pass = 0, fail = 0, failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push({ name: name, msg: e.message }); console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) {
  if (Math.abs(Number(a) - Number(b)) > 1e-6) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b);
}

/* دفتر فيه حديد ومسامير وطقم مكوّن من الاتنين، والوارد بييجي بأمر شراء حقيقي */
function book(ironQty, nailQty) {
  var db = GM.emptyDB('2026-12-01');
  db.items.push({ id: 'iron', code: 'I', name: 'حديد', unit: 'قطعة', cat: 'product', buy: 100, price: 0, cost: 0 });
  db.items.push({ id: 'nail', code: 'N', name: 'مسمار', unit: 'قطعة', cat: 'product', buy: 50, price: 0, cost: 0 });
  db.items.push({ id: 'set1', code: 'S', name: 'طقم', cat: 'product', isSet: true, price: 0,
    recipe: [{ itemId: 'iron', qty: 2 }, { itemId: 'nail', qty: 1 }] });
  db.partners.push({ id: 'p1', kind: 'supplier', name: 'مورد' });
  var po = GM.createPO(db, { partnerId: 'p1', lines: [
    { itemId: 'iron', qty: ironQty, price: 100 },
    { itemId: 'nail', qty: nailQty, price: 50 }] });
  var r = GM.receivePO(db, po.id);
  ok(!r || !r.error, 'أمر الشراء اتستلم: ' + (r && r.error));
  return db;
}
/* مجموع عمود «القيمة» اللي الشاشة والتصدير بيرسموه */
function columnSum(db, opts) {
  return db.items.reduce(function (s, i) { return s + GM.rowValue(db, i.id, opts).value; }, 0);
}

var db = book(10, 10);

test('الطقم 5 أطقم وتكلفته 250 (2×100 + 1×50)', function () {
  eq(GM.setPhysical(db, 'set1'), 5, 'كمية الطقم');
  eq(GM.setCost(db, 'set1'), 250, 'تكلفة الطقم');
});

test('سطر الطقم قيمته صفر ومكتوب إنها في مكوّناته', function () {
  var rv = GM.rowValue(db, 'set1');
  eq(rv.value, 0, 'قيمة سطر الطقم');
  ok(rv.inComponents === true, 'لازم يتعلّم إنها محسوبة في مكوّناته');
  eq(rv.qty, 5, 'الكمية بتفضل معروضة');
  eq(rv.unitCost, 250, 'تكلفة الوحدة بتفضل معروضة');
});

test('سطور المكوّنات زي ما هي: حديد 1000 ومسامير 500', function () {
  eq(GM.rowValue(db, 'iron').value, 1000, 'قيمة الحديد');
  eq(GM.rowValue(db, 'nail').value, 500, 'قيمة المسامير');
  ok(GM.rowValue(db, 'iron').inComponents === false, 'الصنف العادي مش محسوب في حد');
});

test('مجموع العمود = قيمة المخزون الحقيقية 1500 (مش 2750)', function () {
  eq(GM.stockValue(db), 1500, 'قيمة المخزون من اللوطات');
  eq(columnSum(db), 1500, 'مجموع عمود القيمة');
  ok(Math.abs(columnSum(db) - 2750) > 1, 'المجموع مابقاش 2750 (العيب القديم)');
});

test('نفس الرقم لو الطقم بيتعرض بالكمية الخام (decSets)', function () {
  eq(columnSum(db, { rawSets: true }), 1500, 'مجموع العمود في وضع الكمية الخام');
});

test('الإجمالي في التصدير = مجموع السطور = قيمة المخزون', function () {
  var total = columnSum(db);          /* ده اللي بيتحط في خانة «الإجمالي» */
  eq(total, GM.stockValue(db), 'الإجمالي ضد المخزون');
  eq(total, 1500, 'الإجمالي');
});

test('مكوّنات ناقصة: طقم واحد بس — الحساب يفضل مظبوط', function () {
  var b = book(10, 1);
  eq(GM.setPhysical(b, 'set1'), 1, 'الطقم واحد');
  eq(GM.rowValue(b, 'set1').value, 0, 'سطر الطقم صفر');
  eq(columnSum(b), 1050, 'مجموع العمود = 1000 + 50');
  eq(GM.stockValue(b), 1050, 'قيمة المخزون');
});

test('دفتر من غير أطقم: مفيش أي تغيير في الأرقام', function () {
  var b = GM.emptyDB('2026-12-01');
  b.items.push({ id: 'x', name: 'حديد', unit: 'قطعة', cat: 'product', cost: 0 });
  b.partners.push({ id: 'p1', kind: 'supplier', name: 'مورد' });
  var po = GM.createPO(b, { partnerId: 'p1', lines: [{ itemId: 'x', qty: 10, price: 100 }] });
  GM.receivePO(b, po.id);
  eq(columnSum(b), 1000, 'مجموع العمود');
  eq(columnSum(b), GM.stockValue(b), 'مطابق لقيمة المخزون');
});

test('دفتر فاضي: مفيش NaN ولا انفجار', function () {
  var b = GM.emptyDB('2026-12-01');
  eq(columnSum(b), 0, 'المجموع صفر');
  var rv = GM.rowValue(b, 'مش-موجود');
  eq(rv.value, 0, 'صنف مش موجود');
  ok(rv.inComponents === false, 'مش محسوب في حد');
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) { failures.forEach(function (f) { console.log(' - ' + f.name + ': ' + f.msg); }); process.exit(1); }
