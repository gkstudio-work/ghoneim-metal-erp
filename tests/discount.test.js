/* الخصم لازم يعيش من العرض لأمر البيع للفاتورة.
   الغلطة الأصلية: createSO مابيقراش extra، فالتحويل بيرجّع السعر قبل الخصم. */
var GM = require('../logic.js');
var Q = require('../quotes.js');
var fs = require('fs');

var pass = 0, fail = 0, failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; failures.push({ name: name, msg: e.message }); console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function ok(r, what) { if (!r || r.error) throw new Error((what || 'المتوقع نجاح') + ' — رجع: ' + (r && r.error ? r.error : r)); return r; }
function near(a, b, what) { if (Math.abs(Number(a) - Number(b)) > 0.005) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b); }
function eq(a, b, what) { if (a !== b) throw new Error((what || 'مش متساوي') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }

/* التواريخ بتتحسب من النهارده — عشان العرض ماينتهيش لوحده لما التقويم يعدّي */
function dstr(off) {
  var t = new Date(); t.setDate(t.getDate() + (off || 0));
  var m = t.getMonth() + 1, dd = t.getDate();
  return t.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (dd < 10 ? '0' + dd : dd);
}
var D = dstr(-5);   /* العرض اتعمل قبل ٥ أيام وصلاحيته ٣٠ يوم — لسه ساري */

/* دفتر بضاعة: صنف من غير ضريبة عشان الأرقام تبان من غير ضرائب */
function book() {
  var b = Q.emptyBook(D);
  b.items.push({ id: 'i1', name: 'حديد', unit: 'طن', buy: 50, price: 20, tax: false });
  b.items.push({ id: 'i2', name: 'مسامير', unit: 'كجم', buy: 50, price: 20, tax: false });
  b.partners.push({ id: 'sup', kind: 'supplier', name: 'مورد' });
  b.partners.push({ id: 'cus', kind: 'customer', name: 'عميل' });
  b.whs = [{ id: 'w1', name: 'الرئيسي' }];
  return b;
}
function withStock(b, qty) {
  var po = ok(GM.createPO(b, { partnerId: 'sup', date: D, lines: [{ itemId: 'i1', qty: qty, price: 50 }, { itemId: 'i2', qty: qty, price: 50 }] }));
  ok(GM.receivePO(b, po.id, { date: D }));
  return b;
}
function quote(b, lines, extra) {
  var r = ok(Q.createQuote(b, Object.assign({ partnerId: 'cus', date: D, validDays: 30, lines: lines }, extra || {})));
  var nb = ok(Q.sendQuote(r.book, r.ok.id, { asOf: D })).book;
  nb = ok(Q.acceptQuote(nb, r.ok.id, { asOf: D })).book;
  return { book: nb, id: r.ok.id, no: r.ok.no };
}
function soOf(b) { return b.docs.filter(function (d) { return d.kind === 'sale'; }).slice(-1)[0]; }

console.log('— الخصم من العرض لأمر البيع —');

test('١) عرض ٥ × ٢٠ بخصم ١٠٪ → أمر بيع بالصافي ٩٠ مش ١٠٠', function () {
  var q = quote(book(), [{ itemId: 'i1', qty: 5, price: 20, discountType: 'percent', discount: 10 }]);
  near(Q.quoteTotals(q.book, q.id).total, 90, 'صافي العرض');
  var r = ok(Q.convertToSO(q.book, q.id));
  var so = soOf(r.book);
  near(GM.docTotal(so), 90, 'إجمالي أمر البيع');
  near(so.quoteAmount, 90, 'قيمة التحويل المسجلة على العرض');
});

test('٢) فاتورة من أمر البيع بنفس الصافي ٩٠', function () {
  var q = quote(withStock(book(), 10), [{ itemId: 'i1', qty: 5, price: 20, discountType: 'percent', discount: 10 }]);
  var r = ok(Q.convertToSO(q.book, q.id));
  var so = soOf(r.book);
  ok(GM.deliverSO(r.book, so.id, {}));
  var inv = ok(GM.invoiceSO(r.book, so.id)).ok;
  near(GM.docTotal(inv), 90, 'إجمالي الفاتورة');
  near(GM.netTotal(inv), 90, 'صافي الفاتورة');
});

test('٣) تحويل جزئي ٣ من ٥ → أمر بيع ٥٤ (نصيب الصافي)', function () {
  var q = quote(book(), [{ itemId: 'i1', qty: 5, price: 20, discountType: 'percent', discount: 10 }]);
  var line = Q.quoteById(q.book, q.id).lines[0];
  var r = ok(Q.convertToSO(q.book, q.id, { lines: [{ lineId: line.id, qty: 3 }] }));
  near(GM.docTotal(soOf(r.book)), 54, 'إجمالي أمر البيع الجزئي');
  near(r.ok.quoteAmount, 54, 'قيمة التحويل');
});

test('٤) المتبقي في العرض بعد التحويل الجزئي بالصافي = ٣٦', function () {
  var q = quote(book(), [{ itemId: 'i1', qty: 5, price: 20, discountType: 'percent', discount: 10 }]);
  var line = Q.quoteById(q.book, q.id).lines[0];
  var r = ok(Q.convertToSO(q.book, q.id, { lines: [{ lineId: line.id, qty: 3 }] }));
  var t = Q.quoteTotals(r.book, q.id);
  near(t.remainingTotal, 36, 'المتبقي بالصافي');
  near(t.convertedTotal, 54, 'المحوّل بالصافي');
});

test('٥) مجموع التحويلين (٣ + ٢) = ٩٠ مش ١٠٠', function () {
  var q = quote(book(), [{ itemId: 'i1', qty: 5, price: 20, discountType: 'percent', discount: 10 }]);
  var line = Q.quoteById(q.book, q.id).lines[0];
  var r1 = ok(Q.convertToSO(q.book, q.id, { lines: [{ lineId: line.id, qty: 3 }] }));
  var r2 = ok(Q.convertToSO(r1.book, q.id, { lines: [{ lineId: line.id, qty: 2 }] }));
  var sos = r2.book.docs.filter(function (d) { return d.kind === 'sale'; });
  eq(sos.length, 2, 'عدد أوامر البيع');
  near(GM.docTotal(sos[0]) + GM.docTotal(sos[1]), 90, 'مجموع الأمرين');
  var t = Q.quoteTotals(r2.book, q.id);
  near(t.remainingTotal, 0, 'مفيش متبقي');
});

test('٦) خصومات مختلطة (١٠٪ + ١٥ ج.م) → أمر بيع وفاتورة ١٧٥', function () {
  var b = withStock(book(), 10);
  var q = quote(b, [
    { itemId: 'i1', qty: 5, price: 20, discountType: 'percent', discount: 10 },
    { itemId: 'i2', qty: 5, price: 20, discountType: 'amount', discount: 15 }
  ]);
  near(Q.quoteTotals(q.book, q.id).total, 175, 'صافي العرض');
  var r = ok(Q.convertToSO(q.book, q.id));
  var so = soOf(r.book);
  near(GM.docTotal(so), 175, 'إجمالي أمر البيع');
  ok(GM.deliverSO(r.book, so.id, {}));
  var inv = ok(GM.invoiceSO(r.book, so.id)).ok;
  near(GM.docTotal(inv), 175, 'إجمالي الفاتورة');
});

test('٧) العرض مبيتعرضش في «كل المستندات» كتعديل مستند عادي', function () {
  var src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
  var m = src.match(/function docEditable\(d\)[\s\S]{0,900}?return true;/);
  if (!m) throw new Error('مقدرتش أقرا docEditable من app.js');
  eq(m[0].indexOf("'quotation'") >= 0, false, 'quotation لسه جوه docEditable');
});

test('٨) مسار createQuotation القديم اتشال من بناء المستندات', function () {
  var src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
  eq(src.indexOf('GM.createQuotation(db, data)') < 0, true, 'لسه بينادي createQuotation القديمة');
  eq(/d\.kind === 'quotation'\) \{ quoteForm\(d\.id\); return; \}/.test(src), true, 'تعديل العرض مبيعديش على quoteForm');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) { failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); }); process.exit(1); }
