/* GHONEIM METAL — اختبارات وحدة الجرد الفعلي.
   تشغيل: node tests/stocktake.test.js
   من غير أي مكتبات برّه node نفسه. */
var GM = require('../logic.js');
var T = require('../stocktake.js');

var pass = 0, fail = 0, failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push({ name: name, msg: e.message }); console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(res, what) {
  if (!res || res.error) throw new Error((what || 'المتوقع نجاح') + ' — رجع: ' + (res && res.error ? res.error : res));
  return res;
}
function err(res, part) {
  if (!res || !res.error) throw new Error('المتوقع رفض، بس العملية نجحت');
  if (part && res.error.indexOf(part) < 0) throw new Error('رسالة الرفض مش زي المتوقع: "' + res.error + '" — المفروض فيها "' + part + '"');
  return res;
}
function eq(a, b, what) {
  if (a !== b) throw new Error((what || 'مش متساوي') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
}
function near(a, b, what) {
  if (Math.abs(Number(a) - Number(b)) > 0.005) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b);
}
function snap(b) { return JSON.stringify(b); }
function cp(b) { return JSON.parse(JSON.stringify(b)); }

function baseBook() {
  var b = T.emptyBook('2026-12-01');
  b.whs.push({ id: 'w2', name: 'مخزن التشطيب' });
  b.items.push({ id: 'i1', code: 'A1', name: 'حامل جانبي', unit: 'قطعة', cost: 40, price: 60, min: 0 });
  b.items.push({ id: 'i2', code: 'A2', name: 'حامل وسط', unit: 'قطعة', cost: 45, price: 70, min: 0 });
  b.items.push({ id: 'i3', code: 'A3', name: 'طقم 3 قطع', unit: 'طقم', cost: 0, price: 200, isSet: true,
    recipe: [{ itemId: 'i1', qty: 2 }, { itemId: 'i2', qty: 1 }] });
  b.items.push({ id: 'i4', code: 'A4', name: 'حجر جلخ', unit: 'قطعة', cost: 25, price: 35, min: 0 });
  return b;
}
/* بضاعة داخلة المخزن: نفس طريقة البرنامج (حركة مخزون بلوطتها) */
function stock(book, itemId, q, cost, whId) {
  var nb = cp(book);
  GM.addMove(nb, { itemId: itemId, whId: whId || 'w1', qty: q, cost: cost, kind: 'opening', date: '2026-12-01' });
  return nb;
}
function session(book, over) {
  var d = { whId: 'w1', date: '2026-12-05' };
  for (var k in (over || {})) d[k] = over[k];
  return ok(T.startStocktake(book, d)).book;
}
function openSession(book) {
  return book.stocktakes[book.stocktakes.length - 1];
}

console.log('— الجرد الفعلي —');

/* 1 */
test('فتح جلسة جرد: بنود متوقعة من الدفتر وترقيم ST-00001', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i2', 4, 45);
  b = session(b);
  var s = openSession(b);
  eq(s.no, 'ST-00001', 'رقم الجلسة');
  eq(s.status, 'open', 'الحالة');
  eq(s.whName, 'المخزن الرئيسي', 'اسم المخزن');
  eq(s.lines.length, 3, 'عدد البنود (الطقم مش منهم)');
  var l1 = s.lines.filter(function (l) { return l.itemId === 'i1'; })[0];
  eq(l1.expected, 10, 'المتوقع من الدفتر');
  eq(l1.counted, null, 'لسه ما اتعدّش');
  eq(l1.state, 'pending', 'حالة البند');
  eq(s.lines.filter(function (l) { return l.itemId === 'i3'; }).length, 0, 'الطقم بيتجرد بقطعه');
});

/* 2 */
test('كل جلسة بتاخد رقم جديد، وجلسة مفتوحة واحدة بس على المخزن', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  err(T.startStocktake(b, { whId: 'w1', date: '2026-12-05' }), 'جلسة جرد مفتوحة');
  var b2 = ok(T.startStocktake(b, { whId: 'w2', date: '2026-12-05' })).book;
  eq(b2.stocktakes.length, 2, 'جلستين');
  eq(b2.stocktakes[1].no, 'ST-00002', 'ترقيم متسلسل');
});

/* 3 */
test('رفض مخزن مش موجود وتاريخ غلط', function () {
  var b = baseBook();
  err(T.startStocktake(b, { whId: 'w9' }), 'المخزن مش موجود');
  err(T.startStocktake(b, { whId: 'w1', date: '05-12-2026' }), 'YYYY-MM-DD');
});

/* 4 */
test('جرد جزئي: البنود المختارة بس', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b, { itemIds: ['i1', 'i4'], note: 'عد سريع' });
  var s = openSession(b);
  eq(s.partial, true, 'جرد جزئي');
  eq(s.lines.length, 2, 'بندين بس');
  eq(s.lines.map(function (l) { return l.itemId; }).sort().join(','), 'i1,i4', 'البنود المختارة');
  eq(s.note, 'عد سريع', 'ملاحظة الجلسة');
});

/* 5 */
test('رفض صنف مش موجود، ورفض جرد طقم بس', function () {
  var b = baseBook();
  err(T.startStocktake(b, { whId: 'w1', itemIds: ['i1', 'iX'] }), 'الصنف مش موجود في المخزن');
  err(T.startStocktake(b, { whId: 'w1', itemIds: ['i3'] }), 'الطقم بيتجرد بقطعه');
  var full = ok(T.startStocktake(b, { whId: 'w1', itemIds: [] }));
  eq(full.ok.lines.length, 3, 'قائمة فاضية = جرد كل الأصناف');
  eq(full.ok.partial, false, 'مش جرد جزئي');
});

/* 6 */
test('الدفتر الأصلي مابيتغيّرش عند فتح جلسة', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  var before = snap(b);
  var r = ok(T.startStocktake(b, { whId: 'w1', date: '2026-12-05' }));
  eq(snap(b), before, 'الدفتر الأصلي');
  eq(r.book.stocktakes.length, 1, 'الجلسة في النسخة الجديدة');
});

/* 7 */
test('setCount زيادة: الحالة والفرق والقيمة بتكلفة المخزن', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  var r = ok(T.setCount(b, sid, 'i1', 13));
  var l = r.ok;
  eq(l.expected, 10, 'المتوقع');
  eq(l.counted, 13, 'الفعلي');
  eq(l.diff, 3, 'الفرق');
  eq(l.state, 'increase', 'زيادة');
  near(l.cost, 40, 'تكلفة الوحدة');
  near(l.value, 120, 'قيمة الفرق');
});

/* 8 */
test('setCount نقص: القيمة بتكلفة FIFO للوطات اللي بتتصرف', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i1', 10, 50);
  b = session(b);
  var sid = openSession(b).id;
  var l = ok(T.setCount(b, sid, 'i1', 8)).ok;
  eq(l.diff, -12, 'الفرق');
  eq(l.state, 'shortage', 'نقص');
  near(l.cost, 41.67, 'متوسط تكلفة اللي اتصرف (10×40 + 2×50) ÷ 12');
  near(l.value, -500, 'قيمة النقص FIFO');
});

/* 9 */
test('setCount مطابق: فرق صفر وقيمة صفر', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  var l = ok(T.setCount(b, sid, 'i1', 10)).ok;
  eq(l.diff, 0, 'الفرق');
  eq(l.state, 'match', 'مطابق');
  eq(l.value, 0, 'القيمة');
});

/* 10 */
test('رفض الكمية السالبة والكمية اللي مش رقم والكمية الفاضية', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  err(T.setCount(b, sid, 'i1', -1), 'مينفعش تكون سالبة');
  err(T.setCount(b, sid, 'i1', 'abc'), 'لازم تكون رقم');
  err(T.setCount(b, sid, 'i1', ''), 'اكتب الكمية الفعلية');
  err(T.setCount(b, sid, 'i1', null), 'اكتب الكمية الفعلية');
  eq(openSession(b).lines.filter(function (l) { return l.itemId === 'i1'; })[0].counted, null, 'مفيش عد اتسجل');
});

/* 11 */
test('رفض بند مش في الجلسة أو صنف مش في المخزن', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b, { itemIds: ['i1'] });
  var sid = openSession(b).id;
  err(T.setCount(b, sid, 'i4', 5), 'البند مش في جلسة الجرد');
  err(T.setCount(b, sid, 'i3', 5), 'البند مش في جلسة الجرد');
  err(T.setCount(b, 'sX', 'i1', 5), 'جلسة الجرد مش موجودة');
});

/* 12 */
test('setCount مابيلمسش الدفتر الأصلي', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  var before = snap(b);
  ok(T.setCount(b, sid, 'i1', 12));
  eq(snap(b), before, 'الدفتر الأصلي');
});

/* 12ب — البواب: جرد مطابق بالظبط ميعملش مستند فاضي */
test('جرد كل بنوده مطابقة: يترفض ومفيش مستند فاضي', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i2', 5, 45);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 10)).book;
  b = ok(T.setCount(b, sid, 'i2', 5)).book;
  var docsBefore = (b.docs || []).length, movesBefore = b.moves.length;
  err(T.closeStocktake(b, sid), 'مفيش فرق');
  eq((b.docs || []).length, docsBefore, 'مفيش مستند اتضاف');
  eq(b.moves.length, movesBefore, 'مفيش حركة اتضافت');
});

/* 13 */
test('اعتماد الجرد: مستند ST-00001 وحركة تسوية لكل بند فيه فرق بس', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i2', 5, 45);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 13)).book;
  b = ok(T.setCount(b, sid, 'i2', 5)).book;          // مطابق
  b = ok(T.setCount(b, sid, 'i4', 2)).book;          // كان صفر
  var movesBefore = b.moves.length;
  var valBefore = GM.stockValue(b);
  var r = ok(T.closeStocktake(b, sid, { date: '2026-12-06' }));
  var doc = r.ok.doc;
  eq(doc.kind, 'stocktake', 'نوع المستند');
  eq(doc.no, 'ST-00001', 'رقم المستند');
  eq(doc.date, '2026-12-06', 'تاريخ الاعتماد');
  eq(doc.whId, 'w1', 'المخزن');
  eq(doc.lines.length, 3, 'كل البنود المتعدة في المستند');
  eq(doc.movedLines, 2, 'بندين بس فيهم فرق');
  eq(r.book.moves.length - movesBefore, 2, 'حركتين مخزون');
  eq(doc.totalValue, 170, 'قيمة الفرق (3×40 + 2×25)');
  var mv = r.book.moves.filter(function (m) { return m.docId === doc.id; });
  eq(mv.length, 2, 'حركات المستند');
  eq(mv.filter(function (m) { return m.kind === 'stocktake'; }).length, 2, 'نوع الحركة stocktake');
  eq(mv.filter(function (m) { return m.itemId === 'i2'; }).length, 0, 'المطابق مابيتحركش');
  near(GM.stockValue(r.book) - valBefore, 170, 'قيمة المخزن زادت بقيمة الفرق');
});

/* 14 */
test('بعد الاعتماد الرصيد الفعلي = اللي اتعد', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i1', 10, 50);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 8)).book;
  b = ok(T.setCount(b, sid, 'i4', 6)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  eq(GM.physical(b, 'i1', 'w1'), 8, 'رصيد i1');
  eq(GM.physical(b, 'i4', 'w1'), 6, 'رصيد i4');
  var s = b.stocktakes[0];
  eq(s.status, 'closed', 'الجلسة اتقفلت');
  eq(s.docNo, 'ST-00001', 'رقم المستند على الجلسة');
});

/* 15 */
test('منع الاعتماد مرتين', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 12)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  err(T.closeStocktake(b, sid), 'معتمدة بالفعل');
  eq(GM.physical(b, 'i1', 'w1'), 12, 'الرصيد مازادش تاني');
  eq(b.docs.length, 1, 'مستند واحد بس');
});

/* 16 */
test('منع تعديل الكميات بعد الاعتماد', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 12)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  err(T.setCount(b, sid, 'i1', 20), 'مينفعش تتعدل');
});

/* 17 */
test('منع الاعتماد من غير أي بند متعد', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  err(T.closeStocktake(b, openSession(b).id), 'مفيش أي بند متعد');
});

/* 18 */
test('الجرد الجزئي بيعتمد المتعد بس ويسيب الباقي زي ما هو', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i2', 5, 45);
  b = session(b, { itemIds: ['i1', 'i2'] });
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i2', 3)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  var doc = b.docs[0];
  eq(doc.lines.length, 1, 'بند واحد في المستند');
  eq(doc.lines[0].itemId, 'i2', 'البند المتعد');
  eq(GM.physical(b, 'i1', 'w1'), 10, 'i1 زي ما هو');
  eq(GM.physical(b, 'i2', 'w1'), 3, 'i2 اتصحح');
});

/* 19 */
test('جلسة جديدة بعد الاعتماد بتشوف الرصيد المصحح', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 13)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  b = session(b, { date: '2026-12-07' });
  var s2 = openSession(b);
  eq(s2.no, 'ST-00002', 'رقم الجلسة الجديدة');
  eq(s2.lines.filter(function (l) { return l.itemId === 'i1'; })[0].expected, 13, 'المتوقع بعد التسوية');
});

/* 20 */
test('عكس جرد معتمد: حركة عكسية مربوطة، مفيش مسح', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 13)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  var valAfterClose = GM.stockValue(b);
  var docsBefore = b.docs.length, movesBefore = b.moves.length;
  var r = ok(T.reverseStocktake(b, sid, { date: '2026-12-08', reason: 'عد غلط' }));
  eq(r.ok.reversalMoves, 1, 'حركة عكسية واحدة');
  eq(r.book.docs.length, docsBefore, 'مفيش مستند اتشال أو اتزود');
  eq(r.book.moves.length, movesBefore + 1, 'حركة عكسية اتضافت');
  var orig = r.book.moves.filter(function (m) { return m.docId === r.ok.doc.id && m.kind !== 'reversal'; })[0];
  var rev = r.book.moves.filter(function (m) { return m.kind === 'reversal'; })[0];
  eq(rev.qty, -orig.qty, 'الكمية بالعكس');
  eq(rev.ofMoveId, orig.id, 'مربوطة بالحركة الأصلية');
  eq(rev.docNo, 'عكس ST-00001', 'مرجع الحركة العكسية');
  eq(GM.physical(r.book, 'i1', 'w1'), 10, 'الرصيد رجع زي الأول');
  near(GM.stockValue(r.book), GM.stockValue(b) - 120, 'قيمة المخزن رجعت');
  eq(r.ok.doc.reversed, true, 'المستند معكوس');
  eq(r.ok.session.status, 'reversed', 'الجلسة معكوسة');
  eq(r.ok.session.reverseReason, 'عد غلط', 'سبب العكس');
  near(valAfterClose, GM.stockValue(b), 'قيمة بعد الاعتماد');
});

/* 21 */
test('منع عكس جرد مرتين، ومنع عكس جلسة مفتوحة', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  err(T.reverseStocktake(b, sid), 'لسه مفتوحة');
  b = ok(T.setCount(b, sid, 'i1', 12)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  b = ok(T.reverseStocktake(b, sid)).book;
  err(T.reverseStocktake(b, sid), 'معكوسة بالفعل');
  err(T.setCount(b, sid, 'i1', 5), 'معكوسة');
  eq(GM.physical(b, 'i1', 'w1'), 10, 'الرصيد زي الأول');
});

/* 22 */
test('ملخّص جلسة: عدد الزيادة والنقص والمطابق وقيمة الفرق', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i2', 10, 45);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 12)).book;   // +2 × 40 = +80
  b = ok(T.setCount(b, sid, 'i2', 7)).book;    // -3 × 45 = -135
  b = ok(T.setCount(b, sid, 'i4', 0)).book;    // مطابق (صفر = صفر)
  var sum = T.stocktakeSummary(b, sid);
  eq(sum.lines.total, 3, 'كل البنود');
  eq(sum.lines.counted, 3, 'المتعدة');
  eq(sum.lines.uncounted, 0, 'اللي ما اتعدّتش');
  eq(sum.lines.increase, 1, 'زيادة');
  eq(sum.lines.shortage, 1, 'نقص');
  eq(sum.lines.match, 1, 'مطابق');
  eq(sum.totals.increaseQty, 2, 'كمية الزيادة');
  eq(sum.totals.shortageQty, -3, 'كمية النقص');
  eq(sum.totals.diffQty, -1, 'صافي الفرق');
  eq(sum.totals.value, -55, 'قيمة الفرق صافي');
  eq(sum.status, 'open', 'الحالة');
  eq(sum.increases.length, 1, 'صفوف الزيادة');
  eq(sum.shortages.length, 1, 'صفوف النقص');
  eq(sum.rows.filter(function (r) { return r.state === 'shortage'; })[0].stateAr, 'نقص', 'الوصف العربي');
});

/* 23 */
test('ملخّص جلسة مش موجودة، وملخّص كل الجلسات', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  err(T.stocktakeSummary(b, 'sX'), 'جلسة الجرد مش موجودة');
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 11)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  b = ok(T.startStocktake(b, { whId: 'w2', date: '2026-12-09' })).book;
  var all = T.stocktakeSummary(b);
  eq(all.sessions, 2, 'عدد الجلسات');
  eq(all.byStatus.open.count, 1, 'مفتوحة');
  eq(all.byStatus.closed.count, 1, 'مقفولة');
  eq(all.totals.value, 40, 'قيمة الفرق على كل الجلسات');
});

/* 24 */
test('listStocktakes: الترتيب والفلترة', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b, { date: '2026-12-05' });
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 12)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  b = ok(T.startStocktake(b, { whId: 'w2', date: '2026-12-09' })).book;
  var rows = T.listStocktakes(b);
  eq(rows.length, 2, 'كل الجلسات');
  eq(rows[0].no, 'ST-00002', 'الأحدث الأول');
  eq(rows[1].status, 'closed', 'حالة القديمة');
  eq(rows[1].value, 80, 'قيمة فرق القديمة');
  eq(T.listStocktakes(b, { status: 'open' }).length, 1, 'فلترة الحالة');
  eq(T.listStocktakes(b, { whId: 'w1' }).length, 1, 'فلترة المخزن');
  eq(T.listStocktakes(b, { from: '2026-12-08' }).length, 1, 'فلترة التاريخ');
  eq(T.listStocktakes(b, { status: 'reversed' }).length, 0, 'مفيش معكوس');
});

/* 25 */
test('المخزن اتحرك بين العد والاعتماد: الفرق بيتحسب على الرصيد الحقيقي', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 12)).book;         // شاف 10 وعدّ 12
  b = stock(b, 'i1', 3, 40);                          // دخل 3 بعد العد
  var r = ok(T.closeStocktake(b, sid));
  eq(r.ok.doc.lines[0].before, 13, 'الرصيد وقت الاعتماد');
  eq(r.ok.doc.lines[0].diff, -1, 'الفرق الحقيقي');
  eq(GM.physical(r.book, 'i1', 'w1'), 12, 'المخزن بقى زي العد بالظبط');
  var l = r.book.stocktakes[0].lines[0];
  eq(l.stale, true, 'البند اتعلّم إنه اتحرك');
  eq(l.expectedAtCount, 10, 'اللي العدّ شافه');
});

/* 26 */
test('كميات بكسر عشري وحركة واحدة صح', function () {
  var b = stock(baseBook(), 'i4', 10, 25);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i4', 7.25)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  eq(GM.physical(b, 'i4', 'w1'), 7.25, 'رصيد بالكسر');
  eq(b.docs[0].lines[0].diff, -2.75, 'الفرق بالكسر');
  near(b.docs[0].totalValue, -68.75, 'قيمة الفرق');
});

/* 27 */
test('مستند الجرد شكله زي مستندات البرنامج (نفس نوع الحركة والرقم)', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 13)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  var doc = b.docs[0];
  eq(doc.status, 'posted', 'حالة المستند');
  eq(GM.kindAr(doc.kind), 'جرد', 'اسم النوع في البرنامج');
  var mv = b.moves.filter(function (m) { return m.docId === doc.id; })[0];
  eq(mv.docNo, 'ST-00001', 'رقم المستند على الحركة');
  eq(mv.whId, 'w1', 'المخزن على الحركة');
  eq(mv.qty, 3, 'كمية الحركة');
  near(mv.cost, 40, 'تكلفة الحركة');
});

/* 28 */
test('الجرد على مخزن تاني مابيأثرش على مخزن أول', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b, { whId: 'w2' });
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 4)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  eq(GM.physical(b, 'i1', 'w2'), 4, 'رصيد w2');
  eq(GM.physical(b, 'i1', 'w1'), 10, 'رصيد w1 زي ما هو');
});

/* 29 */
test('مفيش اعتماد لجلسة مخزنها اتشال من البرنامج', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 12)).book;
  var broken = cp(b);
  broken.items = broken.items.filter(function (i) { return i.id !== 'i1'; });
  err(T.closeStocktake(broken, sid), 'اتشال من البرنامج');
});

/* 30 */
test('stocktakeById بيرجّع نسخة مابتأثرش على الدفتر', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  b = session(b);
  var s = T.stocktakeById(b, openSession(b).id);
  eq(s.no, 'ST-00001', 'رقم الجلسة');
  s.status = 'closed';
  eq(b.stocktakes[0].status, 'open', 'الدفتر ما اتأثرش');
  eq(T.stocktakeById(b, 'nope'), null, 'جلسة مش موجودة');
});

/* 31 */
test('دورة كاملة: جرد ← اعتماد ← عكس ← جرد تاني بيشوف الأصل', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i2', 6, 45);
  var val0 = GM.stockValue(b);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 7)).book;
  b = ok(T.setCount(b, sid, 'i2', 9)).book;
  b = ok(T.closeStocktake(b, sid)).book;
  var val1 = GM.stockValue(b);
  near(val1 - val0, -3 * 40 + 3 * 45, 'قيمة التسوية = صافي الفرق');
  b = ok(T.reverseStocktake(b, sid)).book;
  near(GM.stockValue(b), val0, 'القيمة رجعت');
  b = session(b, { date: '2026-12-10' });
  var s2 = openSession(b);
  eq(s2.lines.filter(function (l) { return l.itemId === 'i1'; })[0].expected, 10, 'المتوقع رجع للأصل');
  eq(s2.lines.filter(function (l) { return l.itemId === 'i2'; })[0].expected, 6, 'المتوقع رجع للأصل');
});

/* 32 */
test('قيمة الفرق على مستوى المستند = مجموع قيم البنود', function () {
  var b = stock(stock(baseBook(), 'i1', 10, 40), 'i2', 10, 45);
  b = session(b);
  var sid = openSession(b).id;
  b = ok(T.setCount(b, sid, 'i1', 15)).book;
  b = ok(T.setCount(b, sid, 'i2', 2)).book;
  var r = ok(T.closeStocktake(b, sid));
  var doc = r.ok.doc;
  var sum = doc.lines.reduce(function (s, l) { return s + l.value; }, 0);
  near(doc.totalValue, Math.round(sum * 100) / 100, 'مجموع البنود');
  near(doc.totalValue, 5 * 40 - 8 * 45, 'القيمة المتوقعة');
});

/* 33 */
test('كل الدوال بترجّع نسخة جديدة والدفتر الأصلي ما بيتغيّرش على طول الدورة', function () {
  var b = stock(baseBook(), 'i1', 10, 40);
  var before = snap(b);
  var b1 = session(b);
  var sid = openSession(b1).id;
  var b2 = ok(T.setCount(b1, sid, 'i1', 12)).book;
  var b3 = ok(T.closeStocktake(b2, sid)).book;
  ok(T.reverseStocktake(b3, sid));
  eq(snap(b), before, 'الدفتر الأصلي');
  eq(b1.stocktakes[0].lines[0].counted, null, 'النسخة الوسطى ما اتغيرتش بعد كده');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
