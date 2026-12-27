/* GHONEIM METAL — المدقق وتشغيلة البلاستيك
   تشغيلة البلاستيك بتستهلك خامة من مخزن «عند الغير» بحركة مخزون مالهاش سطر مستند
   (سطر المستند هو المفتاح المنتج). قبل كده المدقق كان بيعلّم عليها «فيه فرق» —
   يعني شريط أحمر على كل تشغيلة سليمة، والناس تتعلم تتجاهل الشريط.
   الاختبار ده بيثبت حاجتين: التشغيلة السليمة بتعدّي، والفرق الحقيقي لسه بيتمسك.
   تشغيل: node tests/audit-plastics.test.js */
var GM = require('../logic.js');
var AUDIT = require('../audit.js');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) { if (String(a) !== String(b)) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b); }
function movesCheck(r) { return r.checks.filter(function (c) { return c.id === 'moves'; })[0] || { ok: null }; }

/* دفتر فيه تشغيلة بلاستيك حقيقية الشكل: سطرها المفتاح المنتج، وحركتها فيها خامة خارجة */
function plasticsBook(over) {
  var o = over || {};
  var db = GM.emptyDB('2026-12-01');
  db.items = [
    { id: 'raw', code: 'PP', name: 'بولي امايد', unit: 'كجم', cat: 'product', buy: 60, price: 0, cost: 0, types: [], units: [] },
    { id: 'valve', code: 'BV', name: 'مفتاح بوتاجاز', unit: 'قطعة', cat: 'product', buy: 0, price: 45, cost: 0, types: [], units: [] }
  ];
  db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }, { id: 'w2', name: 'عند الغير', kind: 'other', party: 'ورشة النور' }];
  db.partners = [{ id: 'sup1', kind: 'supplier', name: 'مورد الخامة' }];
  db.plastics = {
    v: 1, products: [{ id: 'plp1', name: 'مفتاح بوتاجاز عادي', rawItemId: 'raw', valveItemId: 'valve', ownWhId: 'w1', grams: 120, wastagePct: 4 }],
    moulds: [], runs: [], partners: [], dists: [], transfers: [], moves: []
  };
  /* الخامة وصلت مخزن الراجل قبل التشغيلة (ملك الشركة) */
  db.moves.push({ id: 'm0', docId: '', itemId: 'raw', whId: 'w2', qty: 50, cost: 60, date: '2026-12-05', kind: 'in' });
  db.docs.push({ id: 'd1', kind: 'plastics', no: 'PL-00001', date: '2026-12-15', status: 'posted',
    lines: [{ id: 'l1', itemId: 'valve', qty: 80, price: 26.25 }],
    plastics: { productId: 'plp1', mouldId: '', injectorWhId: 'w2', kg: 10, wasteKg: 0.4, runCost: 1500, rawCost: 60 } });
  db.moves.push({ id: 'm1', docId: 'd1', itemId: 'raw', whId: 'w2', qty: -(o.kgMove == null ? 10 : o.kgMove), cost: 60, date: '2026-12-15', kind: 'out' });
  db.moves.push({ id: 'm2', docId: 'd1', itemId: 'valve', whId: 'w1', qty: 80, cost: 26.25, date: '2026-12-15', kind: 'in' });
  if (o.extraDoc) o.extraDoc(db);
  return db;
}

test('تشغيلة بلاستيك سليمة: المدقق مابيعلّمهاش «فيه فرق»', function () {
  var r = AUDIT.run(plasticsBook());
  var c = movesCheck(r);
  ok(c.ok === true, 'فحص حركات المخزون فشل: ' + JSON.stringify((c.bad || []).slice(0, 3)));
  eq((c.bad || []).length, 0, 'عدد المستندات اللي فيها فرق');
});

test('الخامة اتحركت أكتر من الكيلو المسجّل: الفرق لسه بيتمسك', function () {
  var r = AUDIT.run(plasticsBook({ kgMove: 12 }));
  var c = movesCheck(r);
  ok(c.ok === false, 'المفروض يمسك فرق 2 كجم في الخامة');
  var hit = (c.bad || []).filter(function (b) { return b.doc === 'PL-00001' && b.item === 'بولي امايد'; })[0];
  ok(hit, 'المستند والصنف مش في التقرير: ' + JSON.stringify(c.bad));
  eq(hit.moves, -12, 'الحركة اللي اتقرت');
  eq(hit.lines, -10, 'المتوقع من التشغيلة');
});

test('الخامة اتحركت أقل من الكيلو: بيتمسك كمان', function () {
  var c = movesCheck(AUDIT.run(plasticsBook({ kgMove: 8 })));
  ok(c.ok === false, 'المفروض يمسك فرق −2 كجم');
});

test('مفتاح أقل من سطر المستند: بيتمسك', function () {
  var b = plasticsBook();
  b.moves.filter(function (m) { return m.id === 'm2'; })[0].qty = 70;
  var c = movesCheck(AUDIT.run(b));
  ok(c.ok === false, 'المفروض يمسك إن المفاتيح 70 والسطر 80');
});

test('بند عادي (تسليم) بيفضل زي ما هو: الفحص ماتضعفش', function () {
  var b = plasticsBook({ extraDoc: function (db) {
    db.docs.push({ id: 'd2', kind: 'delivery', no: 'DN-00001', date: '2026-12-16', status: 'posted',
      lines: [{ id: 'l2', itemId: 'valve', qty: 10 }] });
    /* حركة ناقصة بالعمد: 8 بدل 10 */
    db.moves.push({ id: 'm3', docId: 'd2', itemId: 'valve', whId: 'w1', qty: -8, cost: 26.25, date: '2026-12-16', kind: 'out' });
  } });
  var c = movesCheck(AUDIT.run(b));
  ok(c.ok === false, 'التسليم الناقص لازم يتمسك');
  ok((c.bad || []).some(function (x) { return x.doc === 'DN-00001'; }), 'التسليم مش في التقرير');
  ok(!(c.bad || []).some(function (x) { return x.doc === 'PL-00001'; }), 'التشغيلة السليمة اتعلّمت غلط');
});

test('تشغيلة من غير سجل منتج: مابتنفجرش والفرق بيظهر', function () {
  var b = plasticsBook();
  b.plastics.products = [];
  var r = AUDIT.run(b);
  ok(r && r.checks.length > 0, 'المدقق رجع نتيجة');
  ok(movesCheck(r).ok === false, 'من غير سجل المنتج مفيش طريقة تعرف الخامة — المفروض يظهر فرق مش يسكت');
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) process.exit(1);
