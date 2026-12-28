/* GHONEIM METAL — المدقق وتسليم فيه طقم
   سطر المستند في التسليم هو الطقم، لكن الحركات بتتسجل على مكوّناته (زي ما البرنامج بيعمل
   في التسليم والتالف والمرتجع). المدقق كان بيقارن الحركات بسطر الطقم، فكان بيلاقي فرق
   في كل تسليم فيه طقم — والفرق الحقيقي بيغرق وسط الفروق الكذّابة.
   الاختبار بيثبت: تسليم طقم سليم بيعدّي، والغلط الحقيقي في أي مكوّن لسه بيتمسك.
   تشغيل: node tests/audit-set-delivery.test.js */
var GM = require('../logic.js');
var AUDIT = require('../audit.js');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) { if (String(a) !== String(b)) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b); }
function movesCheck(r) { return r.checks.filter(function (c) { return c.id === 'moves'; })[0] || { ok: null, bad: [] }; }
function badOf(r) { return (movesCheck(r).bad || []); }

/* دفتر: جنب 10 + وسط 10، وطقم = 2 جنب + 1 وسط، وعميل ومورد */
function book() {
  var db = GM.emptyDB('2026-12-01');
  db.items = [
    { id: 'side', code: 'S', name: 'جنب', unit: 'قطعة', cat: 'product', buy: 10, price: 20, cost: 0, types: [], units: [] },
    { id: 'mid', code: 'M', name: 'وسط', unit: 'قطعة', cat: 'product', buy: 15, price: 30, cost: 0, types: [], units: [] },
    { id: 'set1', code: 'T', name: 'طقم جنب ووسط', cat: 'product', isSet: true, price: 90, cost: 0, types: [], units: [],
      recipe: [{ itemId: 'side', qty: 2 }, { itemId: 'mid', qty: 1 }] }
  ];
  db.partners = [{ id: 'sup', kind: 'supplier', name: 'مورد' }, { id: 'cus', kind: 'customer', name: 'عميل' }];
  var po = GM.createPO(db, { partnerId: 'sup', lines: [{ itemId: 'side', qty: 10, price: 10 }, { itemId: 'mid', qty: 10, price: 15 }] });
  GM.receivePO(db, po.id);
  return db;
}
/* تسليم 3 أطقم = 6 جنب + 3 وسط */
function delivered(qtySets) {
  var db = book();
  var so = GM.createSO(db, { partnerId: 'cus', lines: [{ itemId: 'set1', qty: qtySets, price: 90 }] });
  var r = GM.deliverSO(db, so.id);
  ok(!r || !r.error, 'التسليم فشل: ' + (r && r.error));
  return db;
}

test('تسليم طقم سليم: المدقق مابيعلّمش فرق', function () {
  var db = delivered(3);
  var dn = db.docs.filter(function (d) { return d.kind === 'delivery'; })[0];
  ok(dn, 'مفيش مستند تسليم');
  /* الحركات فعلًا على المكوّنات مش على الطقم */
  var mv = db.moves.filter(function (m) { return m.docId === dn.id; });
  eq(mv.filter(function (m) { return m.itemId === 'side'; })[0].qty, -6, 'حركة الجنوب');
  eq(mv.filter(function (m) { return m.itemId === 'mid'; })[0].qty, -3, 'حركة الوسط');
  var c = movesCheck(AUDIT.run(db));
  ok(c.ok === true, 'المدقق علّم فرق في تسليم سليم: ' + JSON.stringify((c.bad || []).slice(0, 3)));
});

test('جنب ناقص في التسليم: الفرق الحقيقي لسه بيتمسك', function () {
  var db = delivered(3);
  var dn = db.docs.filter(function (d) { return d.kind === 'delivery'; })[0];
  db.moves.push({ id: 'x1', docId: dn.id, itemId: 'side', whId: 'w1', qty: -2, cost: 10, date: dn.date, kind: 'out' });
  var bad = badOf(AUDIT.run(db));
  ok(bad.length > 0, 'المفروض يمسك فرق 2 جنب زيادة');
  var hit = bad.filter(function (b) { return b.item === 'جنب'; })[0];
  ok(hit, 'الجنب مش في التقرير: ' + JSON.stringify(bad));
  eq(hit.moves, -8, 'الحركة اللي اتقرت');
  eq(hit.lines, -6, 'المتوقع من الطقم');
});

test('وسط زيادة في التسليم: بيتمسك كمان', function () {
  var db = delivered(3);
  var dn = db.docs.filter(function (d) { return d.kind === 'delivery'; })[0];
  db.moves.push({ id: 'x2', docId: dn.id, itemId: 'mid', whId: 'w1', qty: -1, cost: 15, date: dn.date, kind: 'out' });
  ok(badOf(AUDIT.run(db)).some(function (b) { return b.item === 'وسط'; }), 'الوسط الزيادة مش متمسك');
});

test('حركة على الطقم نفسه بدل مكوّناته: بتتمسك', function () {
  var db = delivered(3);
  var dn = db.docs.filter(function (d) { return d.kind === 'delivery'; })[0];
  /* نمشي المكوّنات ونسجّل الحركة على الطقم — ده مش اللي البرنامج بيعمله، فلازم يتمسك */
  db.moves = db.moves.filter(function (m) { return m.docId !== dn.id; });
  db.moves.push({ id: 'x3', docId: dn.id, itemId: 'set1', whId: 'w1', qty: -3, cost: 35, date: dn.date, kind: 'out' });
  ok(badOf(AUDIT.run(db)).length > 0, 'المفروض يمسك إن الحركة على الطقم مش على المكوّنات');
});

test('تسليم صنف عادي لسه بيتفحص زي الأول (الفحص ماتضعفش)', function () {
  var db = book();
  var so = GM.createSO(db, { partnerId: 'cus', lines: [{ itemId: 'side', qty: 4, price: 20 }] });
  GM.deliverSO(db, so.id);
  var dn = db.docs.filter(function (d) { return d.kind === 'delivery'; })[0];
  ok(movesCheck(AUDIT.run(db)).ok === true, 'تسليم عادي سليم اتعلّم غلط');
  db.moves.push({ id: 'x4', docId: dn.id, itemId: 'side', whId: 'w1', qty: -1, cost: 10, date: dn.date, kind: 'out' });
  ok(badOf(AUDIT.run(db)).some(function (b) { return b.item === 'جنب'; }), 'الزيادة في التسليم العادي مش متمسكة');
});

test('طقم جوه طقم (تفكيك متداخل): بيتفكّ لآخر مكوّن', function () {
  var db = book();
  db.items.push({ id: 'big', code: 'B', name: 'طقم كبير', cat: 'product', isSet: true, price: 200, cost: 0, types: [], units: [],
    recipe: [{ itemId: 'set1', qty: 2 }] });   /* طقم كبير = 2 طقم = 4 جنب + 2 وسط */
  var so = GM.createSO(db, { partnerId: 'cus', lines: [{ itemId: 'big', qty: 1, price: 200 }] });
  var r = GM.deliverSO(db, so.id);
  ok(!r || !r.error, 'التسليم فشل: ' + (r && r.error));
  ok(movesCheck(AUDIT.run(db)).ok === true, 'طقم جوه طقم اتعلّم غلط: ' + JSON.stringify(badOf(AUDIT.run(db)).slice(0, 3)));
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) process.exit(1);
