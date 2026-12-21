/* GHONEIM METAL — اختبارات وحدة عروض الأسعار.
   تشغيل: node tests/quotes.test.js
   من غير أي مكتبات برّه node نفسه. */
var GM = require('../logic.js');
var Q = require('../quotes.js');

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
/* التواريخ بتتحسب من النهارده — عشان مفيش اختبار يموت لما التاريخ الحقيقي يعدّي */
function dstr(off) {
  var t = new Date(); t.setDate(t.getDate() + (off || 0));
  var m = t.getMonth() + 1, dd = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd);
}
var MK_DATE = dstr(-5);   /* عرض اتعمل قبل ٥ أيام — لسه في الصلاحية */

function baseBook() {
  var b = Q.emptyBook('2026-12-01');
  b.items.push({ id: 'i1', name: 'حامل اوني زهر — جانبي', tax: true });
  b.items.push({ id: 'i2', name: 'حامل اوني زهر — وسط', tax: false });
  b.partners.push({ id: 'p1', kind: 'supplier', name: 'الرباح' });
  b.partners.push({ id: 'p2', kind: 'customer', name: 'شركية يونيفيرسل' });
  b.settings = { taxRate: 14 };
  return b;
}
function mk(book, over) {
  var d = { partnerId: 'p2', date: MK_DATE, validDays: 15, lines: [{ itemId: 'i1', qty: 10, price: 100 }] };
  for (var k in (over || {})) d[k] = over[k];
  return ok(Q.createQuote(book, d));
}
function sentBook(book, over) {
  var r = mk(book, over);
  return ok(Q.sendQuote(r.book, r.ok.id, { asOf: r.ok.date })).book;
}
function acceptedBook(book, over) {
  var b = sentBook(book, over);
  var q = ql(b)[ql(b).length - 1];
  return ok(Q.acceptQuote(b, q.id, { asOf: q.date })).book;
}
function ql(b) { return b.docs.filter(function (d) { return d.kind === 'quotation'; }); }
function saleDocs(b) { return b.docs.filter(function (d) { return d.kind === 'sale'; }); }
function idOf(book, no) { return ql(book).filter(function (q) { return q.no === no; })[0].id; }

console.log('— عروض الأسعار: الإنشاء —');

test('عرض سعر جديد بيتسجل مسودة بترقيم QT-00001', function () {
  var r = mk(baseBook());
  eq(ql(r.book).length, 1, 'عدد العروض');
  eq(r.ok.no, 'QT-00001', 'رقم العرض');
  eq(r.ok.status, 'draft', 'الحالة');
  eq(r.ok.partnerName, 'شركية يونيفيرسل', 'اسم العميل');
  eq(r.ok.kind, 'quotation', 'نوع المستند');
});

test('الترقيم بيكمل والصلاحية بتتحسب من تاريخ العرض', function () {
  var b = mk(baseBook()).book;
  var r2 = mk(b);
  eq(r2.ok.no, 'QT-00002', 'الترقيم بيكمل');
  eq(r2.ok.expiryDate, Q.addDays(MK_DATE, 15), 'تاريخ انتهاء الصلاحية = التاريخ + 15 يوم');
});

test('الإجماليات: مجموع البنود، الخصم، الصافي، والضريبة', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100, discount: 10 }] });
  var t = Q.quoteTotals(r.book, r.ok.id);
  near(t.subtotal, 1000, 'مجموع البنود');
  near(t.discount, 100, 'الخصم');
  near(t.net, 900, 'الصافي');
  near(t.tax, 126, 'الضريبة 14% على الصافي');
  near(t.total, 1026, 'الإجمالي');
  eq(t.taxRate, 14, 'نسبة الضريبة من الإعدادات');
});

test('خصم على مستوى المستند: بيتشال من الصافي وبيتنقل لأمر البيع', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100 }], docDiscount: 150 });
  var t = Q.quoteTotals(r.book, r.ok.id);
  near(t.subtotal, 1000, 'مجموع البنود');
  near(t.docDiscount, 150, 'خصم المستند محفوظ');
  near(t.net, 850, 'الصافي بعد خصم المستند');
  var sent = Q.sendQuote(r.book, r.ok.id);
  var acc = Q.acceptQuote(sent.book, r.ok.id);
  var cv = Q.convertToSO(acc.book, r.ok.id, { lines: [{ lineId: acc.ok.lines[0].id, qty: 10 }] });
  ok(!cv.error, 'التحويل نجح: ' + (cv.error || ''));
  var so = cv.book.docs.filter(function (d) { return d.kind === 'sale'; })[0];
  ok(!!so, 'أمر البيع اتعمل');
  near(-Number(so.extra), 150, 'خصم المستند اتنقل لأمر البيع');
  near(GM.docTotal(so), 850, 'إجمالي أمر البيع = صافي العرض');
});

test('الصنف اللي مش عليه ضريبة مابيتحسبش عليه ضريبة', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i2', qty: 5, price: 200 }] });
  var t = Q.quoteTotals(r.book, r.ok.id);
  near(t.net, 1000, 'الصافي');
  near(t.tax, 0, 'مفيش ضريبة');
  near(t.total, 1000, 'الإجمالي');
});

test('من غير نسبة ضريبة في الإعدادات: مفيش ضريبة خالص', function () {
  var b = baseBook(); delete b.settings.taxRate;
  var r = mk(b, { lines: [{ itemId: 'i1', qty: 2, price: 500 }] });
  var t = Q.quoteTotals(r.book, r.ok.id);
  eq(t.taxRate, null, 'النسبة مش متسجلة');
  near(t.tax, 0, 'مفيش ضريبة');
  near(t.total, 1000, 'الإجمالي');
});

test('الخصم بالمبلغ بيتخصم من قيمة البند', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100, discount: 50, discountType: 'amount' }] });
  var t = Q.quoteTotals(r.book, r.ok.id);
  near(t.discount, 50, 'الخصم');
  near(t.net, 950, 'الصافي');
});

test('خصم أكتر من قيمة البند بيترفض', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 1, price: 100, discount: 150, discountType: 'amount' }] }), 'الخصم أكبر من قيمة البند');
});

test('نسبة خصم أكبر من 100% بتترفض', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 1, price: 100, discount: 120 }] }), 'أكبر من 100');
});

test('من غير بنود مفيش عرض سعر', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', lines: [] }), 'بند واحد على الأقل');
});

test('العميل لازم يكون موجود', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'zz', lines: [{ itemId: 'i1', qty: 1, price: 10 }] }), 'الطرف مش موجود');
});

test('المورد مينفعش ياخد عرض سعر', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p1', lines: [{ itemId: 'i1', qty: 1, price: 10 }] }), 'مسجل مورد');
});

test('الصنف لازم يكون موجود في البرنامج', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', lines: [{ itemId: 'nope', qty: 1, price: 10 }] }), 'الصنف مش موجود');
});

test('كمية صفر بتترفض', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 0, price: 10 }] }), 'الكمية لازم أكبر من صفر');
});

test('سعر سالب بيترفض', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 1, price: -5 }] }), 'السعر ميكونش سالب');
});

test('نفس الصنف بنفس النوع متكرر بيترفض', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 1, price: 10 }, { itemId: 'i1', qty: 2, price: 10 }] }), 'متكرر');
});

test('نفس الصنف بنوع مختلف مسموح', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 1, price: 10, type: 'جانبي' }, { itemId: 'i1', qty: 2, price: 12, type: 'وسط' }] });
  eq(r.ok.lines.length, 2, 'بندين');
});

test('تاريخ غلط بيترفض', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', date: '05/12/2026', lines: [{ itemId: 'i1', qty: 1, price: 10 }] }), 'صيغة YYYY-MM-DD');
});

test('الصلاحية الافتراضية 30 يوم', function () {
  var r = mk(baseBook(), { validDays: null });
  eq(r.ok.validDays, 30, 'الافتراضي');
  eq(r.ok.expiryDate, Q.addDays(MK_DATE, 30), 'الانتهاء');
});

test('الصلاحية لازم عدد أيام صحيح', function () {
  err(Q.createQuote(baseBook(), { partnerId: 'p2', validDays: 1.5, lines: [{ itemId: 'i1', qty: 1, price: 10 }] }), 'عدد أيام صحيح');
  err(Q.createQuote(baseBook(), { partnerId: 'p2', validDays: -1, lines: [{ itemId: 'i1', qty: 1, price: 10 }] }), 'عدد أيام صحيح');
});

test('الدفتر الأصلي مابيتغيّرش خالص', function () {
  var b = baseBook();
  var before = snap(b);
  mk(b);
  eq(snap(b), before, 'الدفتر الأصلي زي ما هو');
});

test('ترقيم العروض مستقل عن ترقيم أوامر البيع', function () {
  var b = baseBook();
  GM.createSO(b, { partnerId: 'p2', lines: [{ itemId: 'i1', qty: 1, price: 10 }] });
  var r = mk(b);
  eq(r.ok.no, 'QT-00001', 'العرض رقمه QT-00001');
  eq(saleDocs(r.book)[0].no, 'SO-00001', 'أمر البيع رقمه SO-00001');
});

console.log('— عروض الأسعار: التعديل —');

test('تعديل مسودة بيغيّر البنود والصلاحية والإجماليات', function () {
  var r = mk(baseBook());
  var u = ok(Q.updateQuote(r.book, r.ok.id, { lines: [{ itemId: 'i2', qty: 2, price: 300 }], validDays: 5 }));
  eq(u.ok.no, 'QT-00001', 'الرقم مابيتغيّرش');
  eq(u.ok.expiryDate, Q.addDays(MK_DATE, 5), 'الصلاحية الجديدة');
  near(Q.quoteTotals(u.book, u.ok.id).net, 600, 'الإجمالي الجديد');
  eq(ql(u.book).length, 1, 'مفيش عرض جديد');
});

test('تعديل عرض مش موجود بيترفض', function () {
  err(Q.updateQuote(baseBook(), 'zz', { validDays: 3 }), 'مش موجود');
});

test('تعديل عرض مرسل بيترفض', function () {
  var b = sentBook(baseBook());
  err(Q.updateQuote(b, ql(b)[0].id, { validDays: 3 }), 'للمسودة بس');
});

test('تعديل عرض مقبول بيترفض', function () {
  var b = acceptedBook(baseBook());
  err(Q.updateQuote(b, ql(b)[0].id, { validDays: 3 }), 'المقبول ميتعدلش');
});

test('تعديل عرض محوّل بيترفض', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  err(Q.updateQuote(b, ql(b)[0].id, { validDays: 3 }), 'اتحول لأمر بيع');
});

test('تعديل عرض مرفوض بيترفض', function () {
  var b = sentBook(baseBook());
  b = ok(Q.rejectQuote(b, ql(b)[0].id, { reason: 'غالي' })).book;
  err(Q.updateQuote(b, ql(b)[0].id, { validDays: 3 }), 'مرفوض');
});

test('تعديل عرض ملغي بيترفض', function () {
  var b = mk(baseBook()).book;
  b = ok(Q.cancelQuote(b, ql(b)[0].id, { reason: 'خطأ' })).book;
  err(Q.updateQuote(b, ql(b)[0].id, { validDays: 3 }), 'ملغي');
});

test('تعديل ببنود فاضية بيترفض', function () {
  var r = mk(baseBook());
  err(Q.updateQuote(r.book, r.ok.id, { lines: [] }), 'بند واحد على الأقل');
});

test('تعديل لعميل مورد بيترفض', function () {
  var r = mk(baseBook());
  err(Q.updateQuote(r.book, r.ok.id, { partnerId: 'p1' }), 'مسجل مورد');
});

test('تعديل مابيلمسش الدفتر الأصلي', function () {
  var r = mk(baseBook());
  var before = snap(r.book);
  Q.updateQuote(r.book, r.ok.id, { validDays: 7 });
  eq(snap(r.book), before, 'الدفتر زي ما هو');
});

console.log('— عروض الأسعار: الإرسال والقبول والرفض —');

test('إرسال مسودة بيحوّلها لمرسل ويسجل تاريخ الإرسال', function () {
  var r = mk(baseBook());
  var s = ok(Q.sendQuote(r.book, r.ok.id, { to: 'أ. محمد — يونيفيرسل' }));
  eq(s.ok.status, 'sent', 'الحالة');
  eq(s.ok.sentTo, 'أ. محمد — يونيفيرسل', 'المرسل له');
  if (!s.ok.sentAt) throw new Error('تاريخ الإرسال مش متسجل');
});

test('إرسال نفس العرض مرتين بيترفض', function () {
  var b = sentBook(baseBook());
  err(Q.sendQuote(b, ql(b)[0].id), 'مرسل بالفعل');
});

test('إرسال عرض مقبول بيترفض', function () {
  var b = acceptedBook(baseBook());
  err(Q.sendQuote(b, ql(b)[0].id), 'مقبول بالفعل');
});

test('إرسال عرض ملغي بيترفض', function () {
  var b = mk(baseBook()).book;
  b = ok(Q.cancelQuote(b, ql(b)[0].id, {})).book;
  err(Q.sendQuote(b, ql(b)[0].id), 'ملغي');
});

test('إرسال عرض منتهي الصلاحية بيترفض', function () {
  var r = mk(baseBook(), { date: '2026-11-01', validDays: 5 });
  err(Q.sendQuote(r.book, r.ok.id), 'انتهت صلاحيته');
});

test('إرسال عرض مش موجود بيترفض', function () {
  err(Q.sendQuote(baseBook(), 'zz'), 'مش موجود');
});

test('قبول عرض مرسل بيحوّله لمقبول', function () {
  var b = acceptedBook(baseBook());
  eq(ql(b)[0].status, 'accepted', 'الحالة');
  eq(ql(b)[0].acceptedDate, MK_DATE, 'تاريخ القبول');
});

test('قبول مسودة بيترفض — لازم يتبعت الأول', function () {
  var r = mk(baseBook());
  err(Q.acceptQuote(r.book, r.ok.id), 'لسه مسودة');
});

test('قبول نفس العرض مرتين بيترفض', function () {
  var b = acceptedBook(baseBook());
  err(Q.acceptQuote(b, ql(b)[0].id), 'مقبول بالفعل');
});

test('قبول عرض منتهي الصلاحية بيترفض من غير allowExpired', function () {
  var r = mk(baseBook(), { date: '2026-12-01', validDays: 5 });
  var b = ok(Q.sendQuote(r.book, r.ok.id, { asOf: '2026-12-02' })).book;
  err(Q.acceptQuote(b, ql(b)[0].id, { asOf: '2026-12-07' }), 'انتهت صلاحيته');
});

test('قبول عرض منتهي بـ allowExpired بيسجّل سماح', function () {
  var r = mk(baseBook(), { date: '2026-12-01', validDays: 5 });
  var b = ok(Q.sendQuote(r.book, r.ok.id, { asOf: '2026-12-02' })).book;
  var a = ok(Q.acceptQuote(b, ql(b)[0].id, { asOf: '2026-12-07', allowExpired: true }));
  eq(a.ok.status, 'accepted', 'الحالة');
  eq(a.ok.expiryOverride, true, 'اتسجل سماح الصلاحية');
});

test('قبول عرض مرفوض بيترفض', function () {
  var b = sentBook(baseBook());
  b = ok(Q.rejectQuote(b, ql(b)[0].id, {})).book;
  err(Q.acceptQuote(b, ql(b)[0].id), 'مرفوض');
});

test('قبول عرض ملغي بيترفض', function () {
  var b = mk(baseBook()).book;
  b = ok(Q.cancelQuote(b, ql(b)[0].id, {})).book;
  err(Q.acceptQuote(b, ql(b)[0].id), 'ملغي');
});

test('قبول عرض محوّل بيترفض', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  err(Q.acceptQuote(b, ql(b)[0].id), 'اتحول لأمر بيع');
});

test('رفض عرض مرسل بيسجّل السبب', function () {
  var b = sentBook(baseBook());
  var r = ok(Q.rejectQuote(b, ql(b)[0].id, { reason: 'السعر أعلى من السوق' }));
  eq(r.ok.status, 'rejected', 'الحالة');
  eq(r.ok.rejectReason, 'السعر أعلى من السوق', 'السبب');
});

test('رفض مسودة مسموح — العميل رفض قبل الإرسال', function () {
  var r = mk(baseBook());
  eq(ok(Q.rejectQuote(r.book, r.ok.id, {})).ok.status, 'rejected', 'الحالة');
});

test('رفض نفس العرض مرتين بيترفض', function () {
  var b = sentBook(baseBook());
  b = ok(Q.rejectQuote(b, ql(b)[0].id, {})).book;
  err(Q.rejectQuote(b, ql(b)[0].id, {}), 'مرفوض بالفعل');
});

test('رفض عرض مقبول بيترفض — يتلغى مش يترفض', function () {
  var b = acceptedBook(baseBook());
  err(Q.rejectQuote(b, ql(b)[0].id, {}), 'مقبول');
});

test('رفض عرض محوّل بيترفض', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  err(Q.rejectQuote(b, ql(b)[0].id, {}), 'اتحول لأمر بيع');
});

console.log('— عروض الأسعار: التحويل لأمر بيع —');

test('تحويل كامل بينشئ أمر بيع بنفس البنود والأسعار', function () {
  var b = acceptedBook(baseBook());
  var r = ok(Q.convertToSO(b, ql(b)[0].id));
  eq(saleDocs(r.book).length, 1, 'أمر بيع واحد');
  var so = saleDocs(r.book)[0];
  eq(so.kind, 'sale', 'نوع المستند');
  eq(so.no, 'SO-00001', 'رقم أمر البيع');
  eq(so.partnerId, 'p2', 'العميل');
  eq(so.lines.length, 1, 'بند واحد');
  near(so.lines[0].qty, 10, 'الكمية');
  near(so.lines[0].price, 100, 'السعر');
  eq(so.ref, 'QT-00001', 'مرجع العرض');
  eq(r.ok.status, 'converted', 'حالة العرض');
  eq(r.ok.convertedTo[0].soNo, 'SO-00001', 'التحويل متسجل على العرض');
});

test('التحويل الكامل بيقفل العرض — مينفعش يتحول تاني', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  err(Q.convertToSO(b, ql(b)[0].id), 'اتحول لأمر بيع بالكامل');
  eq(saleDocs(b).length, 1, 'مفيش أمر بيع تاني');
});

test('تحويل مسودة بيترفض', function () {
  var r = mk(baseBook());
  err(Q.convertToSO(r.book, r.ok.id), 'لسه مسودة');
});

test('تحويل عرض مرسل لسه ماتقبلش بيترفض', function () {
  var b = sentBook(baseBook());
  err(Q.convertToSO(b, ql(b)[0].id), 'لازم يتقبل الأول');
});

test('تحويل عرض مرفوض بيترفض', function () {
  var b = sentBook(baseBook());
  b = ok(Q.rejectQuote(b, ql(b)[0].id, {})).book;
  err(Q.convertToSO(b, ql(b)[0].id), 'مرفوض');
});

test('تحويل عرض ملغي بيترفض', function () {
  var b = mk(baseBook()).book;
  b = ok(Q.cancelQuote(b, ql(b)[0].id, {})).book;
  err(Q.convertToSO(b, ql(b)[0].id), 'ملغي');
});

test('تحويل عرض مش موجود بيترفض', function () {
  err(Q.convertToSO(baseBook(), 'zz'), 'مش موجود');
});

test('تحويل جزئي بيسيب المتبقي في العرض', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100 }, { itemId: 'i2', qty: 5, price: 200 }] });
  var b = ok(Q.sendQuote(r.book, r.ok.id)).book;
  b = ok(Q.acceptQuote(b, ql(b)[0].id)).book;
  var q = ql(b)[0];
  var c = ok(Q.convertToSO(b, q.id, { lines: [{ lineId: q.lines[0].id, qty: 4 }] }));
  eq(c.ok.status, 'accepted', 'العرض لسه مفتوح');
  eq(saleDocs(c.book)[0].lines.length, 1, 'أمر البيع فيه البند المحوّل بس');
  near(saleDocs(c.book)[0].lines[0].qty, 4, 'الكمية المحوّلة');
  var t = Q.quoteTotals(c.book, q.id);
  near(t.convertedTotal, 400, 'قيمة المحوّل');
  near(t.remainingTotal, 1600, 'قيمة المتبقي');
  eq(c.ok.lines[0].converted, 4, 'المحوّل متسجل على البند');
});

test('التحويل الجزئي التاني بيكمل ويقفل العرض', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100 }] });
  var b = ok(Q.sendQuote(r.book, r.ok.id)).book;
  b = ok(Q.acceptQuote(b, ql(b)[0].id)).book;
  var q = ql(b)[0];
  b = ok(Q.convertToSO(b, q.id, { lines: [{ lineId: q.lines[0].id, qty: 4 }] })).book;
  var c = ok(Q.convertToSO(b, q.id, { lines: [{ lineId: q.lines[0].id, qty: 6 }] }));
  eq(c.ok.status, 'converted', 'العرض اتقفل');
  eq(saleDocs(c.book).length, 2, 'أمرين بيع');
  eq(saleDocs(c.book)[1].no, 'SO-00002', 'الترقيم بيكمل');
  near(Q.quoteTotals(c.book, q.id).convertedTotal, 1000, 'كله اتحول');
});

test('تحويل كمية أكبر من المتبقي بيترفض', function () {
  var b = acceptedBook(baseBook());
  var q = ql(b)[0];
  err(Q.convertToSO(b, q.id, { lines: [{ lineId: q.lines[0].id, qty: 11 }] }), 'أكبر من المتبقي');
});

test('تحويل بند مش موجود في العرض بيترفض', function () {
  var b = acceptedBook(baseBook());
  err(Q.convertToSO(b, ql(b)[0].id, { lines: [{ lineId: 'zz', qty: 1 }] }), 'مش موجود في العرض');
});

test('تحويل بكمية صفر بيترفض', function () {
  var b = acceptedBook(baseBook());
  var q = ql(b)[0];
  err(Q.convertToSO(b, q.id, { lines: [{ lineId: q.lines[0].id, qty: 0 }] }), 'الكمية لازم أكبر من صفر');
});

test('تحويل بقائمة بنود فاضية بيترفض', function () {
  var b = acceptedBook(baseBook());
  err(Q.convertToSO(b, ql(b)[0].id, { lines: [] }), 'بند واحد على الأقل');
});

test('تحويل عرض منتهي الصلاحية بيترفض من غير allowExpired', function () {
  var b = acceptedBook(baseBook());
  var late = Q.addDays(ql(b)[0].expiryDate, 1);
  err(Q.convertToSO(b, ql(b)[0].id, { date: late }), 'انتهت صلاحيته');
});

test('تحويل عرض منتهي بـ allowExpired مسموح ويسجّل السماح', function () {
  var b = acceptedBook(baseBook());
  var late = Q.addDays(ql(b)[0].expiryDate, 1);
  var c = ok(Q.convertToSO(b, ql(b)[0].id, { date: late, allowExpired: true }));
  eq(c.ok.status, 'converted', 'اتحول');
  eq(c.ok.expiryOverride, true, 'اتسجل السماح');
  eq(saleDocs(c.book)[0].date, late, 'تاريخ أمر البيع');
});

test('لو العميل اتشال من الدفتر التحويل بيترفض', function () {
  var b = acceptedBook(baseBook());
  b.partners = b.partners.filter(function (p) { return p.id !== 'p2'; });
  err(Q.convertToSO(b, ql(b)[0].id), 'مش موجود في الدفتر');
});

test('لو الصنف اتشال من البرنامج التحويل بيترفض', function () {
  var b = acceptedBook(baseBook());
  b.items = b.items.filter(function (i) { return i.id !== 'i1'; });
  err(Q.convertToSO(b, ql(b)[0].id), 'مش موجود في البرنامج');
});

test('التحويل مابيلمسش الدفتر الأصلي', function () {
  var b = acceptedBook(baseBook());
  var before = snap(b);
  Q.convertToSO(b, ql(b)[0].id);
  eq(snap(b), before, 'الدفتر زي ما هو');
});

console.log('— عروض الأسعار: الإلغاء —');

test('إلغاء عرض بيسجّل الحالة والسبب ومابيمسحش', function () {
  var r = mk(baseBook());
  var c = ok(Q.cancelQuote(r.book, r.ok.id, { reason: 'العميل أجّل' }));
  eq(c.ok.status, 'cancelled', 'الحالة');
  eq(c.ok.cancelReason, 'العميل أجّل', 'السبب');
  eq(ql(c.book).length, 1, 'العرض لسه موجود');
  eq(c.ok.no, 'QT-00001', 'الرقم زي ما هو');
});

test('إلغاء نفس العرض مرتين بيترفض', function () {
  var b = mk(baseBook()).book;
  b = ok(Q.cancelQuote(b, ql(b)[0].id, {})).book;
  err(Q.cancelQuote(b, ql(b)[0].id, {}), 'ملغي بالفعل');
});

test('إلغاء عرض محوّل بالكامل بيترفض', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  err(Q.cancelQuote(b, ql(b)[0].id, {}), 'اعكس أمر البيع الأول');
});

test('إلغاء المتبقي من عرض اتحول جزئياً مسموح', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100 }] });
  var b = ok(Q.sendQuote(r.book, r.ok.id)).book;
  b = ok(Q.acceptQuote(b, ql(b)[0].id)).book;
  var q = ql(b)[0];
  b = ok(Q.convertToSO(b, q.id, { lines: [{ lineId: q.lines[0].id, qty: 4 }] })).book;
  var c = ok(Q.cancelQuote(b, q.id, { reason: 'الباقي اتلغى' }));
  eq(c.ok.status, 'cancelled', 'الحالة');
  eq(saleDocs(c.book).length, 1, 'أمر البيع القائم زي ما هو');
  near(Q.quoteRemaining(c.ok), 6, 'المتبقي اتقفل');
});

test('إلغاء عرض مش موجود بيترفض', function () {
  err(Q.cancelQuote(baseBook(), 'zz', {}), 'مش موجود');
});

console.log('— عروض الأسعار: القراءة والإجماليات —');

test('listQuotes بيرجّع كل العروض من الأحدث للأقدم', function () {
  var b = mk(baseBook(), { date: '2026-12-01' }).book;
  b = mk(b, { date: '2026-12-05' }).book;
  b = mk(b, { date: '2026-12-03' }).book;
  var rows = Q.listQuotes(b);
  eq(rows.length, 3, 'العدد');
  eq(rows[0].no, 'QT-00002', 'الأحدث الأول');
  eq(rows[2].no, 'QT-00001', 'الأقدم الآخر');
});

test('listQuotes بيفلتر بالحالة', function () {
  var b = mk(baseBook()).book;
  b = mk(b).book;
  b = ok(Q.sendQuote(b, ql(b)[1].id)).book;
  eq(Q.listQuotes(b, { status: 'sent' }).length, 1, 'المرسل');
  eq(Q.listQuotes(b, { status: 'draft' }).length, 1, 'المسودة');
});

test('listQuotes بيفلتر بالعميل', function () {
  var b = baseBook();
  b.partners.push({ id: 'p3', kind: 'customer', name: 'شركة تانية' });
  b = mk(b).book;
  b = mk(b, { partnerId: 'p3' }).book;
  eq(Q.listQuotes(b, { partnerId: 'p3' }).length, 1, 'عروض العميل التاني');
  eq(Q.listQuotes(b, { partnerId: 'p2' }).length, 1, 'عروض العميل الأول');
});

test('listQuotes بيفلتر بالفترة', function () {
  var b = mk(baseBook(), { date: '2026-12-01' }).book;
  b = mk(b, { date: '2026-12-20' }).book;
  var rows = Q.listQuotes(b, { from: '2026-12-10', to: '2026-12-31' });
  eq(rows.length, 1, 'عرض واحد في الفترة');
  eq(rows[0].no, 'QT-00002', 'العرض الصح');
});

test('openOnly بيستثني المرفوض والمحوّل والملغي', function () {
  var b = mk(baseBook()).book;                    // QT-00001 مسودة
  b = mk(b).book;                                 // QT-00002 مسودة
  b = mk(b).book;                                 // QT-00003 مسودة
  b = ok(Q.rejectQuote(b, ql(b)[0].id, {})).book;
  b = ok(Q.cancelQuote(b, ql(b)[1].id, {})).book;
  var rows = Q.listQuotes(b, { openOnly: true });
  eq(rows.length, 1, 'المفتوح واحد بس');
  eq(rows[0].no, 'QT-00003', 'العرض المفتوح');
});

test('listQuotes بيدوّر برقم العرض أو اسم العميل', function () {
  var b = mk(baseBook()).book;
  eq(Q.listQuotes(b, { q: 'QT-00001' }).length, 1, 'بالرقم');
  eq(Q.listQuotes(b, { q: 'يونيفيرسل' }).length, 1, 'بالاسم');
  eq(Q.listQuotes(b, { q: 'حاجة مش موجودة' }).length, 0, 'مفيش نتايج');
});

test('expiredOnly بيطلع اللي فاتت صلاحيته فعلاً', function () {
  var b = mk(baseBook(), { date: '2026-11-01', validDays: 5 }).book;   // منتهي
  b = mk(b, { date: dstr(-1), validDays: 15 }).book;                   // ساري
  var rows = Q.listQuotes(b, { expiredOnly: true });
  eq(rows.length, 1, 'المنتهي واحد');
  eq(rows[0].no, 'QT-00001', 'العرض المنتهي');
  eq(rows[0].effectiveStatus, 'expired', 'الحالة الفعلية');
});

test('quoteById و quoteByNo بيرجّعوا نسخة من العرض', function () {
  var b = mk(baseBook()).book;
  var id = ql(b)[0].id;
  eq(Q.quoteById(b, id).no, 'QT-00001', 'بالـid');
  eq(Q.quoteByNo(b, 'QT-00001').id, id, 'بالرقم');
  eq(Q.quoteById(b, 'zz'), null, 'مش موجود');
});

test('quoteTotals بيرفض عرض مش موجود', function () {
  err(Q.quoteTotals(baseBook(), 'zz'), 'مش موجود');
});

test('quoteTotals بيقبل كائن العرض نفسه', function () {
  var b = mk(baseBook()).book;
  near(Q.quoteTotals(b, ql(b)[0]).total, 1140, 'الإجمالي بالضريبة');
});

test('الإجمالي بيدوّر صح مع أكتر من بند وخصومات مختلفة', function () {
  var r = mk(baseBook(), {
    lines: [
      { itemId: 'i1', qty: 3, price: 333.33, discount: 5 },
      { itemId: 'i2', qty: 2, price: 149.99, discount: 20, discountType: 'amount' }
    ]
  });
  var t = Q.quoteTotals(r.book, r.ok.id);
  near(t.subtotal, 1299.97, 'مجموع البنود');
  near(t.discount, 70, 'الخصم');
  near(t.net, 1229.97, 'الصافي');
  near(t.tax, 133, 'الضريبة على البند اللي عليه ضريبة بس');
  near(t.total, 1362.97, 'الإجمالي');
});

console.log('— عروض الأسعار: الصلاحية —');

test('العرض مابينتهيش في يوم انتهاء الصلاحية نفسه', function () {
  var b = mk(baseBook(), { date: '2026-12-05', validDays: 15 }).book;
  var q = ql(b)[0];
  eq(Q.isExpired(q, '2026-12-20'), false, 'آخر يوم صلاحية');
  eq(Q.isExpired(q, '2026-12-21'), true, 'اليوم اللي بعده');
});

test('الحالات المقفولة مابيتغيّرش معناها بالصلاحية', function () {
  var b = acceptedBook(baseBook(), { date: '2026-11-01', validDays: 5 });
  var q = ql(b)[0];
  eq(Q.isExpired(q, '2027-01-01'), false, 'المقبول مش منتهي');
  eq(Q.effectiveStatus(q, '2027-01-01'), 'accepted', 'الحالة الفعلية');
});

test('expiredQuotes بيرجّع المنتهي بإجمالياته', function () {
  var b = mk(baseBook(), { date: '2026-11-01', validDays: 5 }).book;
  b = mk(b, { date: '2026-11-10', validDays: 5 }).book;
  var e = Q.expiredQuotes(b, '2026-12-07');
  eq(e.count, 2, 'عرضين منتهيين');
  eq(e.rows.length, 2, 'الصفوف');
  eq(e.rows[0].no, 'QT-00001', 'الأقدم صلاحية الأول');
  near(e.totals.EGP, 2280, 'إجمالي المنتهي');
  eq(e.asOf, '2026-12-07', 'تاريخ التقييم');
});

test('expiredQuotes مابيطلعش المقبول ولا المحوّل ولا المرفوض', function () {
  var b = acceptedBook(baseBook(), { date: '2026-11-01', validDays: 5 });
  b = mk(b, { date: '2026-11-01', validDays: 5 }).book;
  b = ok(Q.rejectQuote(b, ql(b)[1].id, {})).book;
  eq(Q.expiredQuotes(b, '2026-12-07').count, 0, 'مفيش منتهي');
});

test('markExpired بيعلم المسودة والمرسل بس', function () {
  var b = mk(baseBook(), { date: '2026-11-01', validDays: 5 }).book;
  b = acceptedBook(b, { date: '2026-11-01', validDays: 5 });
  var r = ok(Q.markExpired(b, '2026-12-07'));
  eq(r.ok.count, 1, 'عرض واحد اتعلم');
  eq(r.ok.changed[0], 'QT-00001', 'المسودة القديمة');
  eq(ql(r.book)[0].status, 'expired', 'اتعلمت منتهي');
  eq(ql(r.book)[1].status, 'accepted', 'المقبول زي ما هو');
  eq(ql(b)[0].status, 'draft', 'الدفتر الأصلي زي ما هو');
});

test('markExpired مابيلمسش العرض اللي لسه في صلاحيته', function () {
  var b = mk(baseBook(), { date: '2026-12-05', validDays: 15 }).book;
  var r = ok(Q.markExpired(b, '2026-12-07'));
  eq(r.ok.count, 0, 'مفيش تغيير');
  eq(ql(r.book)[0].status, 'draft', 'الحالة زي ما هي');
});

console.log('— عروض الأسعار: المراجعة —');

test('reconcileQuotes بيطلع نضيف على دفتر سليم', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  var r = Q.reconcileQuotes(b);
  eq(r.ok, true, 'المراجعة نضيفة');
  eq(r.checks.length, 4, 'عدد الفحوصات');
});

test('reconcileQuotes بيكشف تحويل أكتر من الكمية', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  ql(b)[0].lines[0].converted = 99;
  var r = Q.reconcileQuotes(b);
  eq(r.ok, false, 'المراجعة لقت مشكلة');
  eq(r.checks[0].ok, false, 'فحص الكميات');
});

test('reconcileQuotes بيكشف أمر بيع مش موجود', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  b.docs = b.docs.filter(function (x) { return x.kind !== 'sale'; });
  var r = Q.reconcileQuotes(b);
  eq(r.ok, false, 'المراجعة لقت مشكلة');
  eq(r.checks[1].ok, false, 'فحص أمر البيع');
});

test('reconcileQuotes بيكشف حالة عرض مش مطابقة', function () {
  var b = acceptedBook(baseBook());
  b = ok(Q.convertToSO(b, ql(b)[0].id)).book;
  ql(b)[0].status = 'accepted';
  var r = Q.reconcileQuotes(b);
  eq(r.ok, false, 'المراجعة لقت مشكلة');
  eq(r.checks[3].ok, false, 'فحص الحالة');
});

test('الدورة الكاملة: عرض → إرسال → قبول → تحويل → تسليم وفاتورة في logic.js', function () {
  var b = acceptedBook(baseBook(), { lines: [{ itemId: 'i1', qty: 4, price: 250 }] });
  b.moves.push({ id: 'm1', itemId: 'i1', whId: 'w1', qty: 10, cost: 100, kind: 'in', docNo: 'افتتاحي' });
  var c = ok(Q.convertToSO(b, ql(b)[0].id));
  b = c.book;
  var dn = GM.deliverSO(b, c.so.id, [{ lineId: c.so.lines[0].id, qty: 4 }]);
  if (!dn || dn.error) throw new Error('التسليم رفض: ' + (dn && dn.error));
  var invRes = GM.invoiceSO(b, c.so.id, [{ lineId: c.so.lines[0].id, qty: 4 }]);
  if (!invRes || invRes.error) throw new Error('الفاتورة رفضت: ' + (invRes && invRes.error));
  var inv = invRes.ok || invRes;
  eq(inv.no, 'INV-00001', 'رقم الفاتورة');
  near(GM.docTotal(inv), 1140, 'قيمة الفاتورة بالضريبة');
  eq(c.so.no, 'SO-00001', 'أمر البيع من العرض');
});

console.log('— عروض الأسعار: التخزين كمستندات —');

function legacyDoc(over) {
  var d = { id: 'd-old', kind: 'quotation', no: 'QT-00009', date: '2026-10-01', partnerId: 'p2',
    status: 'open', lines: [{ id: 'l-old', itemId: 'i1', qty: 2, price: 100 }] };
  for (var k in (over || {})) d[k] = over[k];
  return d;
}
function legacyBook(over) {
  var b = baseBook();
  b.docs.push(legacyDoc(over));
  b.seq.QT = 9;
  return b;
}

test('العرض بيتخزن مستند في db.docs بـ kind=quotation', function () {
  var r = mk(baseBook());
  eq(r.book.docs.length, 1, 'مستند واحد في الدفتر');
  var d = r.book.docs[0];
  eq(d.kind, 'quotation', 'نوع المستند');
  eq(d.no, 'QT-00001', 'الرقم');
  eq(d.status, 'draft', 'الحالة');
  eq(d.validDays, 15, 'الصلاحية محفوظة');
  eq(d.expiryDate, Q.addDays(MK_DATE, 15), 'تاريخ الانتهاء محفوظ');
  eq('quotes' in r.book, false, 'مفيش مصفوفة عروض منفصلة');
});

test('GM.docTotal على المستند بيطلع نفس إجمالي العرض بالخصم والضريبة', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100, discount: 10 }] });
  eq(GM.docTotal(r.book.docs[0]), 1026, 'docTotal');
  eq(Q.quoteTotals(r.book, r.book.docs[0].id).total, 1026, 'إجمالي الوحدة');
  eq(GM.netTotal(r.book.docs[0]), 900, 'الصافي بعد الخصم');
  eq(r.book.docs[0].taxAmt, 126, 'الضريبة محفوظة على المستند');
});

test('أرقام أوامر البيع بتتسجل كنص في convertedTo للشاشات القديمة', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100 }] });
  var b = ok(Q.sendQuote(r.book, r.ok.id)).book;
  b = ok(Q.acceptQuote(b, ql(b)[0].id)).book;
  var c = ok(Q.convertToSO(b, ql(b)[0].id));
  var d = ql(c.book)[0];
  eq(typeof d.convertedTo, 'string', 'convertedTo نص');
  eq(d.convertedTo, 'SO-00001', 'رقم أمر البيع');
  eq(d.conversions.length, 1, 'التفاصيل في conversions');
  eq(d.conversions[0].soNo, 'SO-00001', 'رقم أمر البيع في التفاصيل');
});

test('التحويل الجزئي بيسجل أكتر من أمر بيع في convertedTo', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 10, price: 100 }] });
  var b = ok(Q.sendQuote(r.book, r.ok.id)).book;
  b = ok(Q.acceptQuote(b, ql(b)[0].id)).book;
  var lineId = ql(b)[0].lines[0].id;
  b = ok(Q.convertToSO(b, ql(b)[0].id, { lines: [{ lineId: lineId, qty: 4 }] })).book;
  var c = ok(Q.convertToSO(b, ql(b)[0].id, { lines: [{ lineId: lineId, qty: 6 }] }));
  eq(ql(c.book)[0].convertedTo, 'SO-00001، SO-00002', 'الأمرين');
});

test('العرض القديم (open) بيتقرا مسودة ومن غير صلاحية ومابينتهيش', function () {
  var b = legacyBook();
  var q = Q.quoteById(b, 'd-old');
  eq(q.status, 'draft', 'الحالة مسودة');
  eq(q.expiryDate, '', 'مفيش تاريخ انتهاء');
  eq(q.validDays, null, 'مفيش صلاحية مسجلة');
  eq(Q.isExpired(q, '2030-01-01'), false, 'مابينتهيش');
});

test('العرض القديم بيكمل الدورة العادية من غير allowExpired', function () {
  var b = legacyBook();
  b = ok(Q.sendQuote(b, 'd-old')).book;
  b = ok(Q.acceptQuote(b, 'd-old')).book;
  var c = ok(Q.convertToSO(b, 'd-old'));
  eq(c.ok.status, 'converted', 'اتحول');
  eq(saleDocs(c.book)[0].no, 'SO-00001', 'أمر البيع');
});

test('العرض القديم المحوّل (closed + convertedTo نص) بيتقرا محوّل وميتحولش تاني', function () {
  var b = legacyBook({ status: 'closed', convertedTo: 'SO-00007' });
  b.docs.push({ id: 'so7', kind: 'sale', no: 'SO-00007', date: '2026-10-02', partnerId: 'p2', status: 'open', lines: [{ id: 'sl1', itemId: 'i1', qty: 2, price: 100 }] });
  var q = Q.quoteById(b, 'd-old');
  eq(q.status, 'converted', 'الحالة محوّل');
  near(Q.quoteRemaining(q), 0, 'مفيش متبقي');
  err(Q.convertToSO(b, 'd-old'), 'اتحول لأمر بيع بالكامل');
  eq(Q.reconcileQuotes(b).ok, true, 'المراجعة نضيفة');
});

test('العرض القديم من غير صلاحية: تعديله مابيخترعش تاريخ انتهاء', function () {
  var b = legacyBook();
  var u = ok(Q.updateQuote(b, 'd-old', { note: 'اتكلمنا تاني' }));
  eq(u.ok.expiryDate, '', 'لسه من غير تاريخ انتهاء');
  eq(u.ok.validDays, null, 'لسه من غير صلاحية');
  eq(ql(u.book)[0].expiryDate, '', 'المستند المخزّن زي ما هو');
});

test('markExpired مابيلمسش العروض القديمة من غير صلاحية', function () {
  var b = legacyBook();
  var r = ok(Q.markExpired(b, '2030-01-01'));
  eq(r.ok.count, 0, 'مفيش عرض اتعلم');
  eq(ql(r.book)[0].status, 'open', 'الحالة المخزّنة زي ما هي');
});

test('العروض مابتحركش أرصدة ولا مخزون — الحركة كلها من أمر البيع بس', function () {
  var r = mk(baseBook(), { lines: [{ itemId: 'i1', qty: 4, price: 250 }] });
  var b = r.book;
  eq(GM.partnerBalance(b, 'p2'), 0, 'رصيد العميل بعد الإنشاء');
  eq(GM.reserved(b, 'i1'), 0, 'مفيش حجز من عرض السعر');
  eq(b.moves.length, 0, 'مفيش حركة مخزن');
  b = ok(Q.sendQuote(b, r.ok.id)).book;
  b = ok(Q.acceptQuote(b, ql(b)[0].id)).book;
  eq(GM.partnerBalance(b, 'p2'), 0, 'رصيد العميل بعد القبول');
  eq(GM.reserved(b, 'i1'), 0, 'مفيش حجز بعد القبول');
  var c = ok(Q.convertToSO(b, ql(b)[0].id));
  eq(GM.partnerBalance(c.book, 'p2'), 0, 'لسه مفيش رصيد — أمر البيع مش فاتورة');
  eq(GM.reserved(c.book, 'i1'), 4, 'الحجز جاي من أمر البيع');
  eq(GM.kpis(c.book, '', '').sales, 0, 'مفيش مبيعات مسجلة');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
