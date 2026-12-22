/* GHONEIM METAL — اختبارات وحدة الشيكات.
   تشغيل: node tests/cheques.test.js
   من غير أي مكتبات برّه node نفسه. */
var GM = require('../logic.js');
var Q = require('../cheques.js');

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

function baseBook() {
  var b = Q.emptyBook('2026-12-01');
  b.partners.push({ id: 'p1', kind: 'supplier', name: 'الرباح' });
  b.partners.push({ id: 'p2', kind: 'customer', name: 'شركية يونيفيرسل' });
  b.accounts.push({ id: 'a2', name: 'بنك مصر', kind: 'bank', opening: 0 });
  return b;
}
function inCheque(book, over) {
  var d = { dir: 'in', partnerId: 'p2', number: '123456', bank: 'بنك مصر', amount: 1500, issueDate: '2026-11-20', dueDate: '2026-12-20' };
  for (var k in (over || {})) d[k] = over[k];
  return ok(Q.addCheque(book, d)).book;
}
function outCheque(book, over) {
  var d = { dir: 'out', partnerId: 'p1', number: '778899', bank: 'بنك القاهرة', amount: 2000, issueDate: '2026-11-20', dueDate: '2026-12-25' };
  for (var k in (over || {})) d[k] = over[k];
  return ok(Q.addCheque(book, d)).book;
}
function idOf(book, no) { return book.cheques.filter(function (c) { return c.no === no; })[0].id; }

console.log('— الشيكات —');

/* 1 */
test('شيك وارد بيتسجل في المحفظة بترقيم متسلسل', function () {
  var b = inCheque(baseBook());
  eq(b.cheques.length, 1, 'عدد الشيكات');
  var c = b.cheques[0];
  eq(c.no, 'CHQ-00001', 'رقم الشيك');
  eq(c.status, 'wallet', 'الحالة');
  eq(c.partnerName, 'شركية يونيفيرسل', 'اسم الطرف');
  eq(c.currency, 'EGP', 'العملة الافتراضية');
  var b2 = inCheque(b, { number: '999' });
  eq(b2.cheques[1].no, 'CHQ-00002', 'الترقيم بيكمل');
});

/* 2 */
test('إضافة شيك مابتعملش أي أثر على الدفتر الأصلي', function () {
  var b = baseBook();
  var before = snap(b);
  var r = ok(Q.addCheque(b, { dir: 'in', partnerId: 'p2', number: '1', bank: 'بنك مصر', amount: 100, issueDate: '2026-11-01', dueDate: '2026-12-10' }));
  eq(snap(b), before, 'الدفتر الأصلي اتغيّر');
  eq(r.book.cheques.length, 1, 'النسخة الجديدة فيها الشيك');
  eq(r.book.docs.length, b.docs.length, 'مفيش مستندات اتسجلت');
});

/* 3 */
test('شيك بمبلغ صفر أو سالب بيترفض', function () {
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p2', number: '1', bank: 'بنك مصر', amount: 0, dueDate: '2026-12-10' }), 'أكبر من صفر');
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p2', number: '1', bank: 'بنك مصر', amount: -50, dueDate: '2026-12-10' }), 'أكبر من صفر');
});

/* 4 */
test('شيك من غير بنك أو رقم بيترفض', function () {
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p2', number: '', bank: 'بنك مصر', amount: 100, dueDate: '2026-12-10' }), 'رقم الشيك');
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p2', number: '55', bank: '  ', amount: 100, dueDate: '2026-12-10' }), 'البنك');
});

/* 5 */
test('اتجاه الشيك لازم يطابق نوع الطرف', function () {
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p1', number: '1', bank: 'بنك مصر', amount: 100, dueDate: '2026-12-10' }), 'عميل');
  err(Q.addCheque(baseBook(), { dir: 'out', partnerId: 'p2', number: '2', bank: 'بنك مصر', amount: 100, dueDate: '2026-12-10' }), 'مورد');
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p9', number: '3', bank: 'بنك مصر', amount: 100, dueDate: '2026-12-10' }), 'الطرف مش موجود');
  err(Q.addCheque(baseBook(), { partnerId: 'p2', number: '3', bank: 'بنك مصر', amount: 100, dueDate: '2026-12-10' }), 'حدد نوع الشيك');
});

/* 6 */
test('تاريخ الاستحقاق غلط أو قبل تاريخ الشيك بيترفض', function () {
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p2', number: '1', bank: 'بنك مصر', amount: 100, dueDate: '2026-13-45' }), 'صيغة');
  err(Q.addCheque(baseBook(), { dir: 'in', partnerId: 'p2', number: '2', bank: 'بنك مصر', amount: 100, issueDate: '2026-12-20', dueDate: '2026-12-10' }), 'قبل تاريخ الشيك');
});

/* 7 */
test('نفس الشيك مايتسجلش مرتين على نفس الطرف', function () {
  var b = inCheque(baseBook());
  err(Q.addCheque(b, { dir: 'in', partnerId: 'p2', number: '123456', bank: 'بنك مصر', amount: 1500, issueDate: '2026-11-20', dueDate: '2026-12-20' }), 'مسجل قبل كده');
});

/* 8 */
test('شيك في المحفظة مابيحركش خزنة ولا بنك ولا رصيد طرف', function () {
  var b = inCheque(baseBook());
  near(GM.accountBalance(b, 'a1'), 0, 'رصيد الخزنة');
  near(GM.accountBalance(b, 'a2'), 0, 'رصيد البنك');
  near(GM.partnerBalance(b, 'p2'), 0, 'رصيد العميل');
  eq(b.docs.length, 0, 'مفيش مستند مالي');
});

/* 9 */
test('الإيداع برسم التحصيل مابيحركش فلوس', function () {
  var b = inCheque(baseBook());
  var r = ok(Q.depositCheque(b, idOf(b, 'CHQ-00001'), { date: '2026-12-05', accountId: 'a2' }));
  var c = Q.chequeById(r.book, idOf(b, 'CHQ-00001'));
  eq(c.status, 'deposited', 'الحالة');
  eq(c.depositDate, '2026-12-05', 'تاريخ الإيداع');
  near(GM.accountBalance(r.book, 'a2'), 0, 'رصيد البنك لسه صفر');
  near(GM.partnerBalance(r.book, 'p2'), 0, 'رصيد العميل لسه زي ما هو');
});

/* 10 */
test('دورة كاملة: شيك وارد اتحصل بيزوّد الخزنة ويقلل رصيد العميل', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.depositCheque(b, id, { date: '2026-12-05', accountId: 'a1' })).book;
  var r = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' }));
  b = r.book;
  var c = Q.chequeById(b, id);
  eq(c.status, 'collected', 'الحالة');
  eq(c.docNo, 'RC-00001', 'رقم مستند التحصيل');
  near(c.postedAmount, 1500, 'المبلغ المترحّل');
  near(GM.accountBalance(b, 'a1'), 1500, 'رصيد الخزنة');
  near(GM.partnerBalance(b, 'p2'), -1500, 'رصيد العميل');
  var doc = b.docs.filter(function (d) { return d.id === c.docId; })[0];
  eq(doc.kind, 'receipt', 'نوع المستند');
  eq(doc.ref, 'CHQ-00001', 'المستند مربوط بالشيك');
  near(GM.docTotal(doc), 1500, 'قيمة المستند');
});

/* 11 */
test('دورة كاملة: شيك صادر لمورد اتحصل بيقلل البنك وبيقلل اللي علينا', function () {
  var b = baseBook();
  b.docs.push({ id: 'd0', kind: 'grn', no: 'GRN-00001', date: '2026-12-01', partnerId: 'p1', status: 'posted', lines: [{ qty: 1, price: 2000 }] });
  near(GM.partnerBalance(b, 'p1'), -2000, 'قبل الشيك: علينا 2000');
  b = outCheque(b);
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.depositCheque(b, id, { date: '2026-12-06', accountId: 'a2' })).book;
  b = ok(Q.collectCheque(b, id, { accountId: 'a2', date: '2026-12-26' })).book;
  near(GM.accountBalance(b, 'a2'), -2000, 'رصيد البنك');
  near(GM.partnerBalance(b, 'p1'), 0, 'اللي علينا اتقفل');
  eq(b.docs.filter(function (d) { return d.chequeId === id; })[0].kind, 'payment', 'نوع المستند');
});

/* 12 */
test('المرتجع بعد التحصيل بيرجّع رصيد الطرف والخزنة زي ما كانوا', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' })).book;
  near(GM.accountBalance(b, 'a1'), 1500, 'قبل الرجوع');
  near(GM.partnerBalance(b, 'p2'), -1500, 'قبل الرجوع');
  var r = ok(Q.returnCheque(b, id, { date: '2026-12-25', reason: 'رصيد مش كافي' }));
  b = r.book;
  near(GM.accountBalance(b, 'a1'), 0, 'رصيد الخزنة رجع');
  near(GM.partnerBalance(b, 'p2'), 0, 'رصيد العميل رجع');
  var c = Q.chequeById(b, id);
  eq(c.status, 'returned', 'الحالة');
  eq(c.returnReason, 'رصيد مش كافي', 'سبب الرجوع');
  eq(b.cheques.length, 1, 'الشيك ماتمسحش');
  eq(b.docs[0].reversed, true, 'المستند اتعكس مش اتمسح');
  eq(b.docs.length, 1, 'المستند لسه في الدفتر');
});

/* 13 */
test('المرتجع من برسم التحصيل (من غير تحصيل) مابيلمسش أرصدة', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.depositCheque(b, id, { date: '2026-12-05', accountId: 'a2' })).book;
  b = ok(Q.returnCheque(b, id, { date: '2026-12-09' })).book;
  near(GM.accountBalance(b, 'a2'), 0, 'رصيد البنك');
  near(GM.partnerBalance(b, 'p2'), 0, 'رصيد العميل');
  eq(b.docs.length, 0, 'مفيش مستند اتعكس');
  eq(Q.chequeById(b, id).status, 'returned', 'الحالة');
});

/* 14 */
test('الشيك المرتجع يتودع تاني ويتحصل تاني', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' })).book;
  b = ok(Q.returnCheque(b, id, { date: '2026-12-24' })).book;
  err(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-25' }), 'يتودع تاني');
  b = ok(Q.depositCheque(b, id, { date: '2026-12-26', accountId: 'a1' })).book;
  b = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-28' })).book;
  near(GM.accountBalance(b, 'a1'), 1500, 'الخزنة');
  near(GM.partnerBalance(b, 'p2'), -1500, 'العميل');
  eq(b.docs.length, 2, 'مستندين: الأول معكوس والتاني قائم');
  eq(b.docs[0].reversed, true, 'الأول معكوس');
});

/* 15 */
test('الإلغاء بيسجّل حالة ومابيمسحش الشيك ومابيحركش فلوس', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  var r = ok(Q.cancelCheque(b, id, { date: '2026-12-04', reason: 'اتكتب بالغلط' }));
  b = r.book;
  var c = Q.chequeById(b, id);
  eq(c.status, 'cancelled', 'الحالة');
  eq(c.cancelReason, 'اتكتب بالغلط', 'السبب');
  eq(b.cheques.length, 1, 'الشيك لسه موجود');
  near(GM.accountBalance(b, 'a1'), 0, 'مفيش فلوس اتحركت');
});

/* 16 */
test('شيك محصل مايتلغيش — لازم مرتجع الأول', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' })).book;
  err(Q.cancelCheque(b, id, { date: '2026-12-22' }), 'مرتجع الأول');
});

/* 17 */
test('شيك ملغي مايتحصلش ومايتودعش', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.cancelCheque(b, id, { date: '2026-12-04' })).book;
  err(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' }), 'ملغي');
  err(Q.depositCheque(b, id, { date: '2026-12-05' }), 'ملغي');
  err(Q.cancelCheque(b, id, { date: '2026-12-06' }), 'ملغي بالفعل');
});

/* 18 */
test('الشيك مايتحصلش مرتين', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' })).book;
  err(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-22' }), 'متحصل بالفعل');
  near(GM.accountBalance(b, 'a1'), 1500, 'الخزنة مازادتش مرتين');
});

/* 19 */
test('أعمار الشيكات: فات / خلال 7 / خلال 30 / بعد كده', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'A1', dueDate: '2026-12-01', issueDate: '2026-11-01' });   // فات
  b = inCheque(b, { number: 'A2', dueDate: '2026-12-10', issueDate: '2026-11-01' });   // خلال 7
  b = inCheque(b, { number: 'A3', dueDate: '2026-12-25', issueDate: '2026-11-01' });   // خلال 30
  b = inCheque(b, { number: 'A4', dueDate: '2027-02-01', issueDate: '2026-11-01' });   // بعد كده
  var a = Q.chequeAging(b, '2026-12-07');
  eq(a.buckets.overdue.count, 1, 'فات');
  eq(a.buckets.due7.count, 1, 'خلال 7');
  eq(a.buckets.due30.count, 1, 'خلال 30');
  eq(a.buckets.later.count, 1, 'بعد كده');
  eq(a.buckets.overdue.rows[0].no, 'CHQ-00001', 'شيك الفات');
  near(a.buckets.overdue.amounts.EGP, 1500, 'مبلغ الفات');
  near(a.totals.EGP, 6000, 'إجمالي المفتوح');
  eq(a.count, 4, 'عدد الصفوف');
});

/* 20 */
test('حدود الأعمار: النهاردة مش فات، +7 و+30 داخلين، +8 و+31 بره', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'B0', dueDate: '2026-12-07', issueDate: '2026-11-01' }); // 0 يوم
  b = inCheque(b, { number: 'B7', dueDate: '2026-12-14', issueDate: '2026-11-01' }); // 7
  b = inCheque(b, { number: 'B8', dueDate: '2026-12-15', issueDate: '2026-11-01' }); // 8
  b = inCheque(b, { number: 'B30', dueDate: '2027-01-06', issueDate: '2026-11-01' }); // 30
  b = inCheque(b, { number: 'B31', dueDate: '2027-01-07', issueDate: '2026-11-01' }); // 31
  var a = Q.chequeAging(b, '2026-12-07');
  eq(a.buckets.overdue.count, 0, 'مفيش فات');
  eq(a.buckets.due7.count, 2, '0 و7 داخلين في 7');
  eq(a.buckets.due30.count, 2, '8 و30 داخلين في 30');
  eq(a.buckets.later.count, 1, '31 بره');
  var byNo = {};
  a.rows.forEach(function (r) { byNo[r.no.replace('CHQ-0000', 'B')] = r.days; });
  eq(a.rows[0].days, 0, 'النهاردة = 0');
});

/* 21 */
test('أعمار الشيكات مابتشملش المحصل والمرتجع والملغي', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'C1' });
  b = inCheque(b, { number: 'C2' });
  b = inCheque(b, { number: 'C3' });
  b = inCheque(b, { number: 'C4' });
  var i1 = idOf(b, 'CHQ-00001'), i2 = idOf(b, 'CHQ-00002'), i3 = idOf(b, 'CHQ-00003');
  b = ok(Q.collectCheque(b, i1, { accountId: 'a1', date: '2026-12-21' })).book;
  b = ok(Q.depositCheque(b, i2, { date: '2026-12-05' })).book;
  b = ok(Q.returnCheque(b, i2, { date: '2026-12-08' })).book;
  b = ok(Q.cancelCheque(b, i3, { date: '2026-12-05' })).book;
  var a = Q.chequeAging(b, '2026-12-07');
  eq(a.count, 1, 'بس الشيك اللي في المحفظة');
  eq(a.rows[0].no, 'CHQ-00004', 'هو CHQ-00004');
});

/* 22 */
test('شيك بعملة تانية بيتحسب لوحده ومابيتجمعش مع المصري', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'USD1', amount: 500, currency: 'USD', dueDate: '2026-12-01', issueDate: '2026-11-01' });
  b = inCheque(b, { number: 'EGP1', amount: 1500, dueDate: '2026-12-01', issueDate: '2026-11-01' });
  var a = Q.chequeAging(b, '2026-12-07');
  near(a.totals.EGP, 1500, 'المصري');
  near(a.totals.USD, 500, 'الدولار');
  eq(a.buckets.overdue.count, 2, 'الاتنين فاتوا');
  near(a.buckets.overdue.amounts.USD, 500, 'الدولار في الشهر العقاري');
  eq(Q.listCheques(b, { currency: 'USD' }).length, 1, 'فلترة بالعملة');
});

/* 23 */
test('شيك بعملة تانية مايتحصلش من غير سعر تحويل', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'USD1', amount: 500, currency: 'USD' });
  var id = idOf(b, 'CHQ-00001');
  err(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' }), 'سعر التحويل');
  eq(Q.chequeById(b, id).status, 'wallet', 'فضل في المحفظة');
});

/* 24 */
test('شيك بعملة تانية اتحصل: بيتسجل بالمبلغ الأصلي وسعر التحويل', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'USD1', amount: 500, currency: 'USD' });
  var id = idOf(b, 'CHQ-00001');
  var r = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21', fxRate: 48.5 }));
  b = r.book;
  near(GM.docTotal(r.doc), 24250, 'قيمة المستند بالمصري');
  near(GM.accountBalance(b, 'a1'), 24250, 'رصيد الخزنة');
  eq(r.doc.currency, 'USD', 'عملة الشيك على المستند');
  near(r.doc.origAmount, 500, 'المبلغ الأصلي');
  near(r.doc.fxRate, 48.5, 'سعر التحويل');
  near(Q.chequeById(b, id).postedAmount, 24250, 'المبلغ المترحّل على الشيك');
});

/* 25 */
test('شيك بنفس العملة بيتحصل بسعر 1 حتى لو اتكتب سعر', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  var r = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21', fxRate: 3 }));
  near(GM.docTotal(r.doc), 1500, 'مفيش تحويل على نفس العملة');
  near(Q.chequeById(r.book, id).fxRate, 1, 'السعر اتثبّت على 1');
});

/* 26 */
test('شيكات بنوك مختلفة بتتسجل بأسمائها وبتتفلتر بالبنك', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'X1', bank: 'بنك مصر' });
  b = inCheque(b, { number: 'X2', bank: 'البنك الأهلي' });
  b = outCheque(b, { number: 'X3', bank: 'بنك مصر' });
  eq(Q.listCheques(b, { bank: 'بنك مصر' }).length, 2, 'شيكات بنك مصر');
  eq(Q.listCheques(b, { bank: 'البنك الأهلي' }).length, 1, 'شيكات الأهلي');
  eq(Q.listCheques(b, { dir: 'out' }).length, 1, 'الصادر');
  eq(Q.listCheques(b, { dir: 'in' }).length, 2, 'الوارد');
});

/* 27 */
test('تراكمي على طرف واحد: الشيكات بترتيب الاستحقاق والمجموع الجاري صح', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'T3', amount: 500, dueDate: '2027-01-05', issueDate: '2026-11-01' });
  b = inCheque(b, { number: 'T1', amount: 1000, dueDate: '2026-12-10', issueDate: '2026-11-01' });
  b = inCheque(b, { number: 'T2', amount: 2000, dueDate: '2026-12-20', issueDate: '2026-11-01' });
  var p = Q.partnerCheques(b, 'p2');
  eq(p.count, 3, 'عدد شيكات الطرف');
  eq(p.rows[0].no, 'CHQ-00002', 'الأول بالاستحقاق');
  near(p.rows[0].cum, 1000, 'تراكمي 1');
  near(p.rows[1].cum, 3000, 'تراكمي 2');
  near(p.rows[2].cum, 3500, 'تراكمي 3');
  near(p.totals.EGP, 3500, 'إجمالي الطرف');
  eq(p.byStatus.wallet.count, 3, 'كلهم في المحفظة');
  eq(Q.partnerCheques(b, 'p1').count, 0, 'المورد ليه صفر');
});

/* 28 */
test('chequeEffect مطابق لأرصدة الدفتر قبل وبعد التحصيل وبعد المرتجع', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  var e0 = Q.chequeEffect(b, id);
  near(e0.accountDelta, 0, 'قبل: الخزنة');
  near(e0.partnerDelta, 0, 'قبل: الطرف');
  b = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' })).book;
  var e1 = Q.chequeEffect(b, id);
  near(e1.accountDelta, 1500, 'بعد: الخزنة');
  near(e1.partnerDelta, -1500, 'بعد: الطرف');
  near(GM.accountBalance(b, 'a1'), e1.accountDelta, 'مطابق لرصيد الخزنة');
  b = ok(Q.returnCheque(b, id, { date: '2026-12-25' })).book;
  var e2 = Q.chequeEffect(b, id);
  near(e2.accountDelta, 0, 'بعد الرجوع: الخزنة');
  near(e2.partnerDelta, 0, 'بعد الرجوع: الطرف');
  near(GM.accountBalance(b, 'a1'), 0, 'الرصيد الفعلي');
});

/* 29 */
test('accountChequeImpact: الشيكات في الطريق مش في الرصيد المسجل', function () {
  var b = baseBook();
  b = inCheque(b, { amount: 500, accountId: 'a2' });
  b = outCheque(b, { amount: 300, accountId: 'a2' });
  var im = Q.accountChequeImpact(b, 'a2');
  near(im.posted, 0, 'الرصيد المسجل');
  near(im.pendingIn, 500, 'داخل في الطريق');
  near(im.pendingOut, 300, 'خارج في الطريق');
  near(im.expected, 200, 'المتوقع بعد التحصيل');
  eq(im.pendingCount, 2, 'عدد الشيكات في الطريق');
});

/* 30 */
test('مراجعة الشيكات بتعدي على دفتر سليم وبتلقط شيك محصل من غير مستند', function () {
  var b = inCheque(baseBook());
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.collectCheque(b, id, { accountId: 'a1', date: '2026-12-21' })).book;
  eq(Q.reconcileCheques(b).ok, true, 'دفتر سليم');
  var bad = JSON.parse(JSON.stringify(b));
  bad.docs[0].reversed = true;
  eq(Q.reconcileCheques(bad).ok, false, 'شيك محصل ومستنده معكوس');
  var bad2 = JSON.parse(JSON.stringify(b));
  bad2.docs[0].reversed = true;
  bad2.cheques[0].status = 'wallet';
  eq(Q.reconcileCheques(bad2).ok, true, 'مرتجع مسجل صح: الشيك رجع والمستند معكوس');
});

/* 31 */
test('ملخص الشيكات بالحالة والاتجاه', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'S1', amount: 1000 });
  b = inCheque(b, { number: 'S2', amount: 500 });
  b = outCheque(b, { number: 'S3', amount: 700 });
  var i1 = idOf(b, 'CHQ-00001');
  b = ok(Q.collectCheque(b, i1, { accountId: 'a1', date: '2026-12-21' })).book;
  var s = Q.chequesSummary(b);
  eq(s.count, 3, 'الإجمالي');
  eq(s.byStatus.collected.count, 1, 'محصل');
  near(s.byStatus.collected.amounts.EGP, 1000, 'مبلغ المحصل');
  eq(s.byStatus.wallet.count, 2, 'في المحفظة');
  near(s.byDir.in.amounts.EGP, 1500, 'الوارد كله');
  near(s.byDir.out.amounts.EGP, 700, 'الصادر كله');
  near(s.openTotals.EGP, 1200, 'المفتوح كله');
});

/* 32 */
test('دفتر من غير شيكات: الأعمار والملخص بيرجعوا صفر من غير ما يقعوا', function () {
  var b = baseBook();
  var a = Q.chequeAging(b, '2026-12-07');
  eq(a.count, 0, 'مفيش صفوف');
  eq(a.buckets.overdue.count, 0, 'فات');
  eq(Object.keys(a.totals).length, 0, 'مفيش مبالغ');
  var s = Q.chequesSummary(b);
  eq(s.count, 0, 'الملخص');
  eq(Q.listCheques(b).length, 0, 'القايمة');
  eq(Q.partnerCheques(b, 'p2').count, 0, 'الطرف');
  eq(Q.reconcileCheques(b).ok, true, 'المراجعة');
  eq(Q.chequeEffect(b, 'nope').error ? true : false, true, 'شيك مش موجود');
});

/* 33 */
test('سلسلة كاملة مابتلمسش الدفتر الأصلي', function () {
  var b = baseBook();
  var before = snap(b);
  var r1 = ok(Q.addCheque(b, { dir: 'in', partnerId: 'p2', number: 'Z1', bank: 'بنك مصر', amount: 900, issueDate: '2026-11-20', dueDate: '2026-12-20' }));
  var r2 = ok(Q.depositCheque(r1.book, r1.ok.id, { date: '2026-12-05', accountId: 'a1' }));
  var r3 = ok(Q.collectCheque(r2.book, r1.ok.id, { accountId: 'a1', date: '2026-12-21' }));
  var r4 = ok(Q.returnCheque(r3.book, r1.ok.id, { date: '2026-12-25' }));
  var r5 = ok(Q.cancelCheque(r4.book, r1.ok.id, { date: '2026-12-26' }));
  eq(snap(b), before, 'الدفتر الأصلي اتغيّر');
  eq(r5.book.cheques.length, 1, 'الشيك موجود للنهاية');
  eq(r5.book.cheques[0].history.length, 5, 'كل خطوة متسجلة في تاريخ الشيك');
  eq(r5.book.cheques[0].status, 'cancelled', 'الحالة النهائية');
});


/* 34 */
test('toAgingCheques بيطلّع شكل aging.js بالظبط', function () {
  var b = baseBook();
  b = inCheque(b, { number: 'G1', amount: 1000, dueDate: '2026-12-10', issueDate: '2026-11-01' });
  b = outCheque(b, { number: 'G2', amount: 700, dueDate: '2026-12-15', issueDate: '2026-11-01' });
  b = outCheque(b, { number: 'G3', amount: 400, dueDate: '2026-12-18', issueDate: '2026-11-01' });
  b = inCheque(b, { number: 'G4', amount: 900, dueDate: '2026-12-12', issueDate: '2026-11-01' });
  var i2 = idOf(b, 'CHQ-00002'), i4 = idOf(b, 'CHQ-00004');
  b = ok(Q.collectCheque(b, i2, { accountId: 'a1', date: '2026-12-16' })).book;   // صادر اتحصل → paid
  b = ok(Q.cancelCheque(b, i4, { date: '2026-12-05' })).book;                     // وارد ملغي → cancelled
  var rows = Q.toAgingCheques(b);
  eq(rows.length, 4, 'كل الشيكات');
  rows.forEach(function (r) {
    var keys = Object.keys(r).sort().join(',');
    eq(keys, 'amount,direction,dueDate,status', 'مفاتيح الصف: ' + keys);
    if (['out', 'in'].indexOf(r.direction) < 0) throw new Error('اتجاه غلط: ' + r.direction);
    if (['open', 'paid', 'cancelled'].indexOf(r.status) < 0) throw new Error('حالة غلط: ' + r.status);
    if (typeof r.amount !== 'number') throw new Error('المبلغ مش رقم');
  });
  eq(rows[0].dueDate, '2026-12-10', 'مرتب بالاستحقاق');
  var byDate = {};
  rows.forEach(function (r) { byDate[r.dueDate] = r; });
  eq(byDate['2026-12-15'].direction, 'out', 'الصادر اتجاهه out');
  eq(byDate['2026-12-15'].status, 'paid', 'الصادر اتحصل = paid');
  near(byDate['2026-12-15'].amount, 700, 'مبلغ الصادر');
  eq(byDate['2026-12-18'].status, 'open', 'الصادر المفتوح = open');
  eq(byDate['2026-12-12'].status, 'cancelled', 'الملغي = cancelled');
  eq(Q.toAgingCheques(b, { dir: 'out' }).length, 2, 'فلترة الاتجاه');
});

/* 35 */
test('toAgingCheques: المرتجع مش بيتحسب مفتوح، والعملات التانية مش بتختلط', function () {
  var b = baseBook();
  b = outCheque(b, { number: 'H1', amount: 700, dueDate: '2026-12-15', issueDate: '2026-11-01' });
  b = inCheque(b, { number: 'H2', amount: 500, currency: 'USD', dueDate: '2026-12-15', issueDate: '2026-11-01', fxRate: 48.5 });
  var id = idOf(b, 'CHQ-00001');
  b = ok(Q.depositCheque(b, id, { date: '2026-12-10' })).book;
  b = ok(Q.returnCheque(b, id, { date: '2026-12-16' })).book;
  var rows = Q.toAgingCheques(b);
  eq(rows.length, 1, 'بس شيك العملة الأساسية');
  eq(rows[0].status, 'cancelled', 'المرتجع مش مفتوح');
  var all = Q.toAgingCheques(b, { includeForeign: true });
  eq(all.length, 2, 'بالعملات التانية');
  var usd = all.filter(function (r) { return r.dueDate === '2026-12-15' && r.amount > 1000; })[0];
  near(usd.amount, 24250, 'الدولار محوّل بسعر التحويل');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
