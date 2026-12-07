/* GHONEIM METAL — اختبارات وحدة التنبيهات.
   تشغيل: node tests/alerts.test.js
   من غير أي مكتبات برّه node نفسه. */
var GM = require('../logic.js');
var ALERTS = require('../alerts.js');

var pass = 0, fail = 0, failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push({ name: name, msg: e.message }); console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function eq(a, b, what) {
  if (a !== b) throw new Error((what || 'مش متساوي') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
}
function near(a, b, what) {
  if (Math.abs(Number(a) - Number(b)) > 0.005) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b);
}
function ok(cond, what) { if (!cond) throw new Error(what || 'الشرط مش متحقق'); }
function snap(b) { return JSON.stringify(b); }

/* ---------- بناء دفتر ---------- */
var seq = 0;
function mkBook() {
  var b = GM.emptyDB('2026-12-01');
  b.partners.push({ id: 'p1', kind: 'supplier', name: 'الرباح' });
  b.partners.push({ id: 'p2', kind: 'customer', name: 'شركية يونيفيرسل' });
  return b;
}
function item(b, id, min, name) {
  b.items.push({ id: id, code: '', name: name || ('صنف ' + id), unit: 'قطعة', buy: 50, price: 80, min: min || 0, cost: 50 });
  return id;
}
function move(b, itemId, qty, date, cost) {
  seq++;
  b.moves.push({ id: 'm' + seq, date: date || '2026-11-01', itemId: itemId, whId: 'w1', qty: qty, cost: cost == null ? 50 : cost });
}
function doc(b, o) {
  seq++;
  var d = {
    id: o.id || ('d' + seq), kind: o.kind, no: o.no || ('DOC-' + seq), date: o.date || '2026-11-01',
    status: o.status || 'posted', lines: o.lines || [], partnerId: o.partnerId || '', pay: o.pay || []
  };
  if (o.dueDate) d.dueDate = o.dueDate;
  if (o.ref) d.ref = o.ref;
  if (o.dir) d.dir = o.dir;
  b.docs.push(d);
  return d;
}
function invoice(b, o) {
  var x = o || {};
  return doc(b, { id: x.id, kind: 'invoice', no: x.no, date: x.date, partnerId: x.partnerId || 'p2',
    dueDate: x.dueDate, lines: [{ id: 'l' + (++seq), qty: 1, price: x.amount == null ? 3000 : x.amount }] });
}
function receipt(b, o) {
  var x = o || {};
  return doc(b, { kind: 'receipt', no: x.no, date: x.date || '2026-11-20', partnerId: x.partnerId || 'p2',
    ref: x.ref, pay: [{ accountId: x.accountId || 'a1', amount: x.amount == null ? 3000 : x.amount }],
    lines: [{ id: 'l' + (++seq), qty: 1, price: x.amount == null ? 3000 : x.amount }] });
}
function grn(b, o) {
  var x = o || {};
  return doc(b, { kind: 'grn', no: x.no, date: x.date || '2026-12-01', partnerId: x.partnerId || 'p1',
    lines: [{ id: 'l' + (++seq), qty: 1, price: x.amount == null ? 5000 : x.amount }] });
}
function cheque(b, o) {
  seq++;
  var c = { id: o.id || ('q' + seq), no: o.no || 'CHQ-00001', dir: o.dir || 'out', status: o.status || 'wallet',
    dueDate: o.dueDate, amount: o.amount == null ? 2000 : o.amount, bank: o.bank || 'بنك القاهرة',
    number: o.number || '778899', partnerName: o.partnerName || 'الرباح', currency: o.currency || 'EGP' };
  if (!(b.cheques instanceof Array)) b.cheques = [];
  b.cheques.push(c);
  return c;
}
var TODAY = '2026-12-07';
function run(b, o) {
  var opts = { today: TODAY };
  for (var k in (o || {})) opts[k] = o[k];
  return ALERTS.computeAlerts(b, opts);
}
function ofType(alerts, refType) { return alerts.filter(function (a) { return a.refType === refType; }); }
function one(alerts, refType) {
  var rows = ofType(alerts, refType);
  if (rows.length !== 1) throw new Error('المتوقع تنبيه واحد من نوع ' + refType + '، لقيت ' + rows.length);
  return rows[0];
}
function levels(alerts) { return alerts.map(function (a) { return a.level; }); }

console.log('— التنبيهات —');

/* 1 */
test('دفتر فاضي: مفيش أي تنبيه', function () {
  eq(run(mkBook()).length, 0, 'عدد التنبيهات');
});

/* 2 */
test('دفتر مش صالح أو فاضي تماماً: بترجع قايمة فاضية مش خطأ', function () {
  eq(ALERTS.computeAlerts(null, {}).length, 0, 'null');
  eq(ALERTS.computeAlerts(undefined, {}).length, 0, 'undefined');
  eq(ALERTS.computeAlerts({}, { today: TODAY }).length, 0, 'كائن فاضي');
});

/* 3 */
test('صنف خلص من المخزن: danger ومبلغه صفر', function () {
  var b = mkBook();
  item(b, 'i1', 0, 'حامل وسط');
  move(b, 'i1', 10); move(b, 'i1', -10);
  var a = one(run(b), 'item');
  eq(a.level, 'danger', 'المستوى');
  eq(a.refId, 'i1', 'الصنف');
  eq(a.id, 'item:i1', 'المعرّف');
  eq(a.amount, 0, 'مبلغ تنبيه المخزون');
  ok(a.detail.indexOf('حامل وسط') >= 0, 'اسم الصنف في التفصيل');
});

/* 4 */
test('صنف تحت حد الطلب: warn ومش danger', function () {
  var b = mkBook();
  item(b, 'i1', 10, 'حامل جانبي');
  move(b, 'i1', 6);
  var a = one(run(b), 'item');
  eq(a.level, 'warn', 'المستوى');
  ok(a.detail.indexOf('6') >= 0, 'المتاح في التفصيل');
});

/* 5 */
test('صنف لسه مااتعاملش ومفيش له حد: مش تنبيه', function () {
  var b = mkBook();
  item(b, 'i1', 0, 'صنف جديد');
  eq(run(b).length, 0, 'عدد التنبيهات');
});

/* 6 */
test('صنف مفيش له حركة بس متسجل له حد طلب: تنبيه واحد بس (خلص، مش خلص+تحت الحد)', function () {
  var b = mkBook();
  item(b, 'i1', 5, 'حامل وسط');
  var rows = ofType(run(b), 'item');
  eq(rows.length, 1, 'عدد تنبيهات الصنف');
  eq(rows[0].level, 'danger', 'المستوى');
});

/* 7 */
test('صنف عنده رصيد أكبر من الحد: مفيش تنبيه', function () {
  var b = mkBook();
  item(b, 'i1', 5);
  move(b, 'i1', 20);
  eq(ofType(run(b), 'item').length, 0, 'عدد تنبيهات المخزون');
});

/* 8 */
test('متأخرات عميل: danger بالمبلغ الصحيح', function () {
  var b = mkBook();
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-20' });
  invoice(b, { amount: 2000, date: '2026-10-01', dueDate: '2026-10-25' });
  var a = one(run(b), 'partner');
  eq(a.level, 'danger', 'المستوى');
  eq(a.refId, 'p2', 'العميل');
  eq(a.id, 'customer:p2', 'المعرّف');
  near(a.amount, 5000, 'إجمالي المتأخر');
  ok(a.detail.indexOf('شركية يونيفيرسل') >= 0, 'اسم العميل في التفصيل');
});

/* 9 */
test('حد المتأخرات: 30 يوم بالظبط مش تنبيه، و31 يوم تنبيه', function () {
  var b1 = mkBook();
  invoice(b1, { amount: 1000, date: '2026-10-01', dueDate: '2026-11-07' });   // فات 30 يوم
  eq(run(b1).length, 0, 'عند الحد بالظبط');
  var b2 = mkBook();
  invoice(b2, { amount: 1000, date: '2026-10-01', dueDate: '2026-11-06' });   // فات 31 يوم
  eq(one(run(b2), 'partner').level, 'danger', 'بعد الحد بيوم');
});

/* 10 */
test('عميل سدد الفاتورة بالكامل: مفيش تنبيه متأخرات', function () {
  var b = mkBook();
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });
  receipt(b, { amount: 3000, date: '2026-11-15' });
  eq(ofType(run(b), 'partner').length, 0, 'عدد تنبيهات الأطراف');
});

/* 11 */
test('تحصيل جزئي بيقلل مبلغ المتأخرات', function () {
  var b = mkBook();
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });
  receipt(b, { amount: 1000, date: '2026-11-15' });
  near(one(run(b), 'partner').amount, 2000, 'الباقي بعد التحصيل');
});

/* 12 */
test('مدة السداد بتاعة العميل بتأجل الاستحقاق', function () {
  var b = mkBook();
  b.partners.filter(function (p) { return p.id === 'p2'; })[0].termsDays = 45;
  invoice(b, { amount: 3000, date: '2026-11-01' });          // استحقاق 2026-12-16 — لسه
  eq(ofType(run(b), 'partner').length, 0, 'عدد تنبيهات الأطراف');
  b.partners.filter(function (p) { return p.id === 'p2'; })[0].termsDays = 0;
  eq(one(run(b), 'partner').level, 'danger', 'بنفس الفاتورة من غير مدة سداد');
});

/* 13 */
test('تاريخ الاستحقاق المكتوب على المستند بيكسب مدة السداد', function () {
  var b = mkBook();
  b.partners.filter(function (p) { return p.id === 'p2'; })[0].termsDays = 90;
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-09-20' });
  eq(one(run(b), 'partner').level, 'danger', 'المستند استحقاقه قديم');
});

/* 14 */
test('مورد هيستحق خلال المدة: info', function () {
  var b = mkBook();
  b.partners.filter(function (p) { return p.id === 'p1'; })[0].termsDays = 11;
  grn(b, { amount: 5000, date: '2026-12-01' });               // استحقاق 2026-12-12 — باقي 5 يوم
  var a = one(run(b), 'partner');
  eq(a.level, 'info', 'المستوى');
  eq(a.refId, 'p1', 'المورد');
  eq(a.id, 'supplier:p1', 'المعرّف');
  near(a.amount, 5000, 'المبلغ');
});

/* 15 */
test('مورد هيستحق بعد المدة: مفيش تنبيه', function () {
  var b = mkBook();
  b.partners.filter(function (p) { return p.id === 'p1'; })[0].termsDays = 30;
  grn(b, { amount: 5000, date: '2026-12-01' });               // استحقاق 2026-12-31
  eq(run(b).length, 0, 'عدد التنبيهات');
});

/* 16 */
test('مورد مستحق فات استحقاقه: warn', function () {
  var b = mkBook();
  grn(b, { amount: 5000, date: '2026-12-01' });               // استحقاق نفس اليوم — فات 6 يوم
  var a = one(run(b), 'partner');
  eq(a.level, 'warn', 'المستوى');
  ok(a.detail.indexOf('فات استحقاقه') >= 0, 'نص التفصيل');
});

/* 17 */
test('شيك صادر مستحق خلال 7 أيام: warn', function () {
  var b = mkBook();
  cheque(b, { dueDate: '2026-12-12', amount: 2000 });         // باقي 5 يوم
  var a = one(run(b), 'cheque');
  eq(a.level, 'warn', 'المستوى');
  near(a.amount, 2000, 'المبلغ');
  eq(a.refType, 'cheque', 'النوع');
});

/* 18 */
test('حد الشيكات: 7 أيام تنبيه، و8 أيام لأ', function () {
  var b1 = mkBook();
  cheque(b1, { dueDate: '2026-12-14' });
  eq(ofType(run(b1), 'cheque').length, 1, 'عند الحد بالظبط');
  var b2 = mkBook();
  cheque(b2, { dueDate: '2026-12-15' });
  eq(ofType(run(b2), 'cheque').length, 0, 'بعد الحد بيوم');
});

/* 19 */
test('شيك صادر فات استحقاقه: danger', function () {
  var b = mkBook();
  cheque(b, { dueDate: '2026-12-01' });
  eq(one(run(b), 'cheque').level, 'danger', 'المستوى');
});

/* 20 */
test('شيك وارد أو محصل أو ملغي: مش تنبيه', function () {
  var b = mkBook();
  cheque(b, { dir: 'in', dueDate: '2026-12-08' });
  cheque(b, { status: 'collected', dueDate: '2026-12-08' });
  cheque(b, { status: 'cancelled', dueDate: '2026-12-08' });
  cheque(b, { status: 'returned', dueDate: '2026-12-08' });
  eq(ofType(run(b), 'cheque').length, 0, 'عدد تنبيهات الشيكات');
});

/* 21 */
test('دفتر من غير شيكات خالص: مفيش كراش', function () {
  var b = mkBook();
  ok(!(b.cheques instanceof Array), 'الدفتر مش فيه شيكات');
  eq(run(b).length, 0, 'عدد التنبيهات');
});

/* 22 */
test('صفقة شريك سريع مفتوحة قديمة: warn', function () {
  var b = mkBook();
  b.fastDeals = [{ id: 'f1', no: 'FD-00001', partnerId: 'fp1', partnerName: 'عمرو', status: 'open', capital: 10000, date: '2026-11-10' }];
  var a = one(run(b), 'deal');
  eq(a.level, 'warn', 'المستوى');
  near(a.amount, 10000, 'رأس المال');
});

/* 23 */
test('حد الصفقات: 14 يوم مش تنبيه، 15 يوم تنبيه', function () {
  var b1 = mkBook();
  b1.fastDeals = [{ id: 'f1', no: 'FD-00001', partnerName: 'عمرو', status: 'open', capital: 10000, date: '2026-11-23' }];
  eq(run(b1).length, 0, 'عند الحد بالظبط');
  var b2 = mkBook();
  b2.fastDeals = [{ id: 'f1', no: 'FD-00001', partnerName: 'عمرو', status: 'open', capital: 10000, date: '2026-11-22' }];
  eq(one(run(b2), 'deal').level, 'warn', 'بعد الحد بيوم');
});

/* 24 */
test('صفقة مقفولة أو لسه جديدة: مش تنبيه', function () {
  var b = mkBook();
  b.fastDeals = [
    { id: 'f1', no: 'FD-00001', status: 'closed', capital: 10000, date: '2026-10-01' },
    { id: 'f2', no: 'FD-00002', status: 'open', capital: 5000, date: '2026-12-05' }
  ];
  eq(ofType(run(b), 'deal').length, 0, 'عدد تنبيهات الصفقات');
});

/* 25 */
test('خزنة رصيدها سالب: danger', function () {
  var b = mkBook();
  b.accounts.push({ id: 'a2', name: 'خزنة غنيم', kind: 'cash', opening: 0 });
  doc(b, { kind: 'expense', no: 'EX-00001', date: '2026-12-02', lines: [{ id: 'l1', qty: 1, price: 500 }],
    pay: [{ accountId: 'a2', amount: -500 }] });
  var a = one(run(b), 'account');
  eq(a.level, 'danger', 'المستوى');
  eq(a.refId, 'a2', 'الحساب');
  near(a.amount, -500, 'الرصيد السالب');
});

/* 26 */
test('خزنة رصيدها موجب: مش تنبيه', function () {
  var b = mkBook();
  b.accounts.push({ id: 'a2', name: 'خزنة غنيم', kind: 'cash', opening: 0 });
  doc(b, { kind: 'expense', no: 'EX-00001', date: '2026-12-02', lines: [{ id: 'l1', qty: 1, price: 500 }],
    pay: [{ accountId: 'a2', amount: -500 }] });
  receipt(b, { amount: 1000, date: '2026-12-03', accountId: 'a2' });
  eq(ofType(run(b), 'account').length, 0, 'عدد تنبيهات الخزائن');
});

/* 27 */
test('مستند مفتوح من غير ترحيل من أكتر من 14 يوم: info', function () {
  var b = mkBook();
  item(b, 'i1', 0);
  doc(b, { kind: 'sale', no: 'SO-00002', date: '2026-11-01', status: 'open', partnerId: 'p2',
    lines: [{ id: 'l1', itemId: 'i1', qty: 10, price: 10500 }] });
  var a = one(run(b), 'doc');
  eq(a.level, 'info', 'المستوى');
  eq(a.refId, 'd' + seq, 'المستند');
  near(a.amount, 105000, 'قيمة المستند');
  ok(a.detail.indexOf('SO-00002') >= 0, 'رقم المستند في التفصيل');
});

/* 28 */
test('مستند مرحّل أو مستند جديد: مش تنبيه', function () {
  var b = mkBook();
  item(b, 'i1', 0);
  doc(b, { kind: 'sale', no: 'SO-00001', date: '2026-10-01', status: 'posted', partnerId: 'p2',
    lines: [{ id: 'l1', itemId: 'i1', qty: 1, price: 100 }] });
  doc(b, { kind: 'purchase', no: 'PO-00009', date: '2026-12-05', status: 'open', partnerId: 'p1',
    lines: [{ id: 'l2', itemId: 'i1', qty: 1, price: 100 }] });
  eq(ofType(run(b), 'doc').length, 0, 'عدد تنبيهات المستندات');
});

/* 29 */
test('المدقق: الفرق بيتحول تنبيه danger', function () {
  var b = mkBook();
  item(b, 'i1', 0);
  doc(b, { kind: 'grn', no: 'GRN-00001', date: '2026-12-01', partnerId: 'p1',
    lines: [{ id: 'l1', itemId: 'i1', qty: 5, price: 100 }] });     // استلام من غير أي حركة مخزون
  var audits = ofType(run(b), 'audit');
  eq(audits.length, 1, 'عدد تنبيهات المدقق');
  eq(audits[0].level, 'danger', 'المستوى');
  eq(audits[0].id, 'audit:moves', 'المعرّف');
  ok(audits[0].title.indexOf('المدقق') >= 0, 'العنوان');
});

/* 29ب */
test('أمر تشغيل لسه مفتوح مش بيتحول «فرق في المدقق»', function () {
  var b = mkBook();
  item(b, 'i1', 0);
  doc(b, { kind: 'production', no: 'PR-00001', date: '2026-12-05', status: 'open', itemId: 'i1', qty: 5,
    stages: [{ pieces: 5, rate: 15 }] });
  eq(ofType(run(b), 'audit').length, 0, 'عدد تنبيهات المدقق');
});

/* 29ج */
test('أمر تشغيل مفتوح مايغطيش على فرق حقيقي في نفس الفحص', function () {
  var b = mkBook();
  item(b, 'i1', 0);
  doc(b, { kind: 'production', no: 'PR-00001', date: '2026-12-05', status: 'open', itemId: 'i1', qty: 5 });
  doc(b, { kind: 'grn', no: 'GRN-00001', date: '2026-12-01', partnerId: 'p1',
    lines: [{ id: 'l1', itemId: 'i1', qty: 5, price: 100 }] });
  var audits = ofType(run(b), 'audit');
  eq(audits.length, 1, 'عدد تنبيهات المدقق');
  eq(audits[0].id, 'audit:moves', 'الفحص');
});

/* 30 */
test('opts.audit = false بيقفل تنبيهات المدقق', function () {
  var b = mkBook();
  item(b, 'i1', 0);
  doc(b, { kind: 'grn', no: 'GRN-00001', date: '2026-12-01', partnerId: 'p1',
    lines: [{ id: 'l1', itemId: 'i1', qty: 5, price: 100 }] });
  eq(ofType(run(b, { audit: false }), 'audit').length, 0, 'عدد تنبيهات المدقق');
});

/* 31 */
test('الترتيب: danger الأول، وبعده warn، وبعده info', function () {
  var b = mkBook();
  item(b, 'i1', 10, 'حامل وسط');                     // warn: تحت الحد
  move(b, 'i1', 5);
  item(b, 'i2', 0, 'حامل جانبي');                    // danger: خلص
  move(b, 'i2', 3); move(b, 'i2', -3);
  b.partners.filter(function (p) { return p.id === 'p1'; })[0].termsDays = 11;
  grn(b, { amount: 5000, date: '2026-12-01' });      // info: مورد هيستحق بعد 5 يوم
  var ls = levels(run(b));
  eq(ls[0], 'danger', 'الأول danger');
  eq(ls[ls.length - 1], 'info', 'الأخير info');
  eq(ls.join(','), 'danger,warn,info', 'الترتيب كامل');
});

/* 32 */
test('الترتيب داخل danger: صنف خلص قبل خزنة سالبة قبل متأخرات عميل', function () {
  var b = mkBook();
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });    // متأخرات عميل
  b.accounts.push({ id: 'a2', name: 'خزنة غنيم', kind: 'cash', opening: 0 });
  doc(b, { kind: 'expense', no: 'EX-00001', date: '2026-12-02', lines: [{ id: 'l1', qty: 1, price: 500 }],
    pay: [{ accountId: 'a2', amount: -500 }] });                              // خزنة سالبة
  item(b, 'i1', 0, 'حامل وسط');
  move(b, 'i1', 4); move(b, 'i1', -4);                                        // صنف خلص
  var ids = run(b).map(function (a) { return a.id; });
  eq(ids.join(','), 'item:i1,account:a2,customer:p2', 'ترتيب الأولوية');
});

/* 33 */
test('الترتيب: الأقدم استحقاقاً بيطلع الأول بين نفس النوع', function () {
  var b = mkBook();
  b.partners.push({ id: 'p3', kind: 'customer', name: 'عميل تاني' });
  invoice(b, { amount: 1000, date: '2026-08-01', dueDate: '2026-09-01' });               // فات 97 يوم
  doc(b, { kind: 'invoice', no: 'INV-00077', date: '2026-10-01', partnerId: 'p3',
    dueDate: '2026-10-15', lines: [{ id: 'l9', qty: 1, price: 1000 }] });                 // فات 53 يوم
  var ids = ofType(run(b), 'partner').map(function (a) { return a.id; });
  eq(ids.join(','), 'customer:p2,customer:p3', 'الأقدم أول');
});

/* 34 */
test('الترتيب: لو نفس المستوى والشرايط، المبلغ الأكبر الأول', function () {
  var b = mkBook();
  b.partners.push({ id: 'p3', kind: 'customer', name: 'عميل صغير' });
  invoice(b, { amount: 9000, date: '2026-09-01', dueDate: '2026-10-01' });
  doc(b, { kind: 'invoice', no: 'INV-00078', date: '2026-09-01', partnerId: 'p3',
    dueDate: '2026-10-01', lines: [{ id: 'l9', qty: 1, price: 500 }] });
  var rows = ofType(run(b), 'partner');
  near(rows[0].amount, 9000, 'الأكبر الأول');
  near(rows[1].amount, 500, 'الأصغر بعده');
});

/* 35 */
test('كل تنبيه فيه المفاتيح السبعة بس وبقيم سليمة', function () {
  var b = mkBook();
  item(b, 'i1', 10, 'حامل وسط'); move(b, 'i1', 5);
  item(b, 'i2', 0, 'حامل جانبي'); move(b, 'i2', 3); move(b, 'i2', -3);
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });
  cheque(b, { dueDate: '2026-12-01' });
  b.fastDeals = [{ id: 'f1', no: 'FD-00001', status: 'open', capital: 10000, date: '2026-11-01' }];
  doc(b, { kind: 'sale', no: 'SO-00002', date: '2026-11-01', status: 'open', partnerId: 'p2', lines: [] });
  var rows = run(b);
  ok(rows.length >= 5, 'عدد التنبيهات');
  rows.forEach(function (a) {
    eq(Object.keys(a).sort().join(','), 'amount,detail,id,level,refId,refType,title', 'مفاتيح التنبيه');
    ok(['danger', 'warn', 'info'].indexOf(a.level) >= 0, 'مستوى غلط: ' + a.level);
    ok(typeof a.id === 'string' && a.id.length > 0, 'المعرّف فاضي');
    ok(typeof a.title === 'string' && a.title.length > 0, 'العنوان فاضي');
    ok(typeof a.detail === 'string' && a.detail.length > 0, 'التفصيل فاضي');
    ok(typeof a.amount === 'number' && isFinite(a.amount), 'المبلغ مش رقم');
    ok(typeof a.refId === 'string' && a.refId.length > 0, 'مرجع التنبيه فاضي');
  });
});

/* 36 */
test('معرّفات التنبيهات كلها مختلفة', function () {
  var b = mkBook();
  item(b, 'i1', 10); move(b, 'i1', 5);
  item(b, 'i2', 0); move(b, 'i2', 3); move(b, 'i2', -3);
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });
  cheque(b, { dueDate: '2026-12-01' });
  var ids = run(b).map(function (a) { return a.id; });
  eq(ids.length, ids.filter(function (v, i) { return ids.indexOf(v) === i; }).length, 'فيه معرّف مكرر');
});

/* 37 */
test('opts مخصصة: overdueDays أكبر بتلغي تنبيه العميل', function () {
  var b = mkBook();
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-20' });   // فات 48 يوم
  eq(ofType(run(b), 'partner').length, 1, 'بالإعداد الافتراضي');
  eq(ofType(run(b, { overdueDays: 60 }), 'partner').length, 0, 'بحد 60 يوم');
  eq(ofType(run(b, { overdueDays: 40 }), 'partner').length, 1, 'بحد 40 يوم');
});

/* 38 */
test('opts.today بيحسب على تاريخ تاني مش على تاريخ الجهاز', function () {
  var b = mkBook();
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-11-20' });
  eq(ofType(run(b, { today: '2026-11-25' }), 'partner').length, 0, 'قبل الاستحقاق بمدة');
  eq(ofType(run(b, { today: '2026-12-30' }), 'partner').length, 1, 'بعد الاستحقاق بمدة');
});

/* 39 */
test('الدالة مابتلمسش الدفتر خالص', function () {
  var b = mkBook();
  item(b, 'i1', 10, 'حامل وسط'); move(b, 'i1', 5);
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });
  cheque(b, { dueDate: '2026-12-01' });
  b.fastDeals = [{ id: 'f1', no: 'FD-00001', status: 'open', capital: 10000, date: '2026-11-01' }];
  var before = snap(b);
  run(b);
  eq(snap(b), before, 'الدفتر اتغيّر');
});

/* 40 */
test('الشيك بيتنبّه بمبلغه وعملته في التفصيل', function () {
  var b = mkBook();
  cheque(b, { dueDate: '2026-12-10', amount: 750, currency: 'USD', bank: 'بنك مصر', number: '4455' });
  var a = one(run(b), 'cheque');
  near(a.amount, 750, 'مبلغ الشيك');
  ok(a.detail.indexOf('USD') >= 0, 'العملة في التفصيل');
  ok(a.detail.indexOf('4455') >= 0, 'رقم الشيك في التفصيل');
});

/* 41 */
test('متأخرات مستند مرتجع للعميل بتقلل المتأخر', function () {
  var b = mkBook();
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });
  doc(b, { kind: 'ret', no: 'RET-00001', date: '2026-11-01', partnerId: 'p2', dir: 'in',
    lines: [{ id: 'l1', qty: 1, price: 1000 }] });
  near(one(run(b), 'partner').amount, 2000, 'المتأخر بعد المرتجع');
});

/* 42 */
test('كل الأنواع مع بعض في دفتر واحد: كل نوع بيطلع مرة واحدة على الأقل', function () {
  var b = mkBook();
  b.partners.filter(function (p) { return p.id === 'p1'; })[0].termsDays = 11;
  item(b, 'i1', 0, 'حامل وسط'); move(b, 'i1', 3); move(b, 'i1', -3);
  item(b, 'i2', 10, 'حامل جانبي'); move(b, 'i2', 4);
  invoice(b, { amount: 3000, date: '2026-09-01', dueDate: '2026-10-01' });
  grn(b, { amount: 5000, date: '2026-12-01' });
  cheque(b, { dueDate: '2026-12-10' });
  b.accounts.push({ id: 'a2', name: 'خزنة غنيم', kind: 'cash', opening: 0 });
  doc(b, { kind: 'expense', no: 'EX-00001', date: '2026-12-02', lines: [{ id: 'l1', qty: 1, price: 500 }],
    pay: [{ accountId: 'a2', amount: -500 }] });
  b.fastDeals = [{ id: 'f1', no: 'FD-00001', status: 'open', capital: 10000, date: '2026-11-01' }];
  doc(b, { kind: 'sale', no: 'SO-00002', date: '2026-11-01', status: 'open', partnerId: 'p2', lines: [] });
  var rows = run(b);
  var types = rows.map(function (a) { return a.refType; });
  ['item', 'partner', 'cheque', 'account', 'deal', 'doc'].forEach(function (t) {
    ok(types.indexOf(t) >= 0, 'مفيش تنبيه من نوع ' + t);
  });
  ok(rows.filter(function (a) { return a.level === 'danger'; }).length >= 3, 'فيه 3 danger على الأقل');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
