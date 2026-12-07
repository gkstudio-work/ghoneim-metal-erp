/* GHONEIM METAL — اختبارات وحدة «الشريك السريع».
   تشغيل: node tests/fastpartner.test.js
   من غير أي مكتبات برّه node نفسه. */
var FP = require('../fastpartner.js');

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

/* دفتر فاضي + شريك واحد برأس مال 10,000 */
function baseBook() { return FP.emptyBook('2026-12-01'); }
function withPartner(capital) {
  var b = baseBook();
  var r = ok(FP.addFastPartner(b, { name: 'عمرو السيد', phone: '01001234567', capital: capital || 10000, date: '2026-12-01' }));
  return { book: r.book, id: r.ok.id, partner: r.ok };
}
function alloc(book, id, dealId, capital, date) {
  return ok(FP.allocateToDeal(book, id, { dealId: dealId, capital: capital, date: date || '2026-12-02' })).book;
}
function closeDeal(book, dealId, revenue, cogs, expenses, date) {
  return ok(FP.closeDeal(book, dealId, { revenue: revenue, cogs: cogs, expenses: expenses, date: date || '2026-12-03' }));
}

console.log('— الشريك السريع —');

/* 1 */
test('إضافة شريك سريع بتسجّل رأس المال وكشف حساب مبدئي', function () {
  var w = withPartner(10000);
  eq(w.book.fastPartners.length, 1, 'عدد الشركاء');
  eq(w.partner.no, 'FP-00001', 'رقم الشريك');
  eq(w.partner.status, 'active', 'الحالة');
  var b = FP.partnerBalances(w.book, w.id);
  eq(b.capital, 10000, 'رأس المال');
  eq(b.balance, 10000, 'الرصيد');
  eq(b.free, 10000, 'الرصيد الحر');
  var st = ok(FP.partnerStatement(w.book, w.id)).ok;
  eq(st.moves.length, 1, 'حركة واحدة');
  eq(st.moves[0].kind, 'capital_in', 'نوع الحركة');
  eq(st.moves[0].balance, 10000, 'الرصيد بعد الحركة');
});

/* 2 */
test('كل الدوال نقية: الدفتر الأصلي مابيتغيّرش', function () {
  var w = withPartner(10000);
  var b0 = w.book, before = snap(b0);
  var r = ok(FP.allocateToDeal(b0, w.id, { dealId: 'D-1', capital: 4000, date: '2026-12-02' }));
  eq(snap(b0), before, 'الدفتر الأصلي اتغيّر عند التخصيص');
  var b1 = r.book, before1 = snap(b1);
  var r2 = ok(FP.closeDeal(b1, 'D-1', { revenue: 6000, cogs: 4000, expenses: 500, date: '2026-12-03' }));
  eq(snap(b1), before1, 'الدفتر الأصلي اتغيّر عند إغلاق الصفقة');
  var b2 = r2.book, before2 = snap(b2);
  var r3 = ok(FP.withdrawProfit(b2, w.id, { amount: 100, date: '2026-12-04' }));
  eq(snap(b2), before2, 'الدفتر الأصلي اتغيّر في سحب الأرباح');
  var b3 = r3.book, before3 = snap(b3);
  var r4 = ok(FP.compoundProfit(b3, w.id, { amount: 100, date: '2026-12-04' }));
  eq(snap(b3), before3, 'الدفتر الأصلي اتغيّر في التراكم');
  var b4 = r4.book, before4 = snap(b4);
  ok(FP.withdrawCapital(b4, w.id, { amount: 100, date: '2026-12-04' }));
  eq(snap(b4), before4, 'الدفتر الأصلي اتغيّر في سحب رأس المال');
});

/* 3 */
test('بيانات ناقصة أو غلط بتترفض برسالة عربي مفهومة', function () {
  var b = baseBook();
  err(FP.addFastPartner(b, { capital: 5000 }), 'اسم الشريك');
  err(FP.addFastPartner(b, { name: 'عمرو', capital: 0 }), 'أكبر من صفر');
  err(FP.addFastPartner(b, { name: 'عمرو', capital: -100 }), 'أكبر من صفر');
  err(FP.addFastPartner(b, { name: 'عمرو', capital: 5000, date: '01-12-2026' }), 'YYYY-MM-DD');
  err(FP.addFastPartner(b, { name: 'عمرو', capital: 5000, phone: '12' }), 'تليفون');
  err(FP.addFastPartner(null, { name: 'عمرو', capital: 5000 }), 'الدفتر غير صالح');
});

/* 4 */
test('نفس اسم الشريك مايتسجلش مرتين (والمقفول مايمنعش)', function () {
  var w = withPartner(10000);
  err(FP.addFastPartner(w.book, { name: 'عمرو السيد', capital: 5000, date: '2026-12-02' }), 'نفس الاسم');
  var closed = ok(FP.closePartner(w.book, w.id, { date: '2026-12-20' })).book;
  ok(FP.addFastPartner(closed, { name: 'عمرو السيد', capital: 5000, date: '2026-12-21' }));
});

/* 5 */
test('تخصيص رأس مال لصفقة بيحجز من الرصيد الحر مش من الرصيد كله', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 6000);
  var bal = FP.partnerBalances(b, w.id);
  eq(bal.capital, 10000, 'رأس المال زي ما هو');
  eq(bal.allocated, 6000, 'المحجوز');
  eq(bal.free, 4000, 'الحر');
  eq(bal.balance, 10000, 'الرصيد الكلي');
  var d = FP.dealById(b, 'D-1');
  eq(d.status, 'open', 'الصفقة مفتوحة');
  eq(d.capital, 6000, 'رأس مال الصفقة');
});

/* 6 */
test('تخصيص أكبر من المتاح بيترفض', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 6000);
  err(FP.allocateToDeal(b, w.id, { dealId: 'D-2', capital: 4000.01, date: '2026-12-02' }), 'المتاح');
  ok(FP.allocateToDeal(b, w.id, { dealId: 'D-2', capital: 4000, date: '2026-12-02' }), 'بالظبط المتاح');
});

/* 7 */
test('الصفقة المقفولة مابتتعدلش، والمفتوحة بتقبل زيادة', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 3000);
  b = alloc(b, w.id, 'D-1', 2000, '2026-12-03');   // top-up
  eq(FP.dealById(b, 'D-1').capital, 5000, 'رأس مال الصفقة بعد الزيادة');
  eq(FP.dealById(b, 'D-1').allocations.length, 2, 'عدد دفعات التخصيص');
  var r = closeDeal(b, 'D-1', 7000, 5000, 500, '2026-12-04');
  err(FP.allocateToDeal(r.book, w.id, { dealId: 'D-1', capital: 100, date: '2026-12-05' }), 'مابتتعدلش');
});

/* 8 */
test('الصفقة مابتتخصصش لشريك تاني', function () {
  var w = withPartner(10000);
  var r2 = ok(FP.addFastPartner(w.book, { name: 'هدى', capital: 8000, date: '2026-12-01' }));
  var b = alloc(r2.book, w.id, 'D-1', 3000);
  err(FP.allocateToDeal(b, r2.ok.id, { dealId: 'D-1', capital: 1000, date: '2026-12-02' }), 'شريك تاني');
});

/* 9 */
test('مثال الكابتن: رأس مال 10,000 وربح 5,000 → 2,500 / 1,250 / 1,250', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 10000);
  var r = closeDeal(b, 'D-1', 18000, 12000, 1000, '2026-12-05');
  eq(r.ok.shares.net, 5000, 'الربح الصافي');
  eq(r.ok.shares.partner, 2500, 'نصيب الشريك');
  eq(r.ok.shares.captain, 1250, 'نصيب الكابتن');
  eq(r.ok.shares.company, 1250, 'حصة الشركة');
  var bal = FP.partnerBalances(r.book, w.id);
  eq(bal.profitEarned, 2500, 'أرباح الشريك');
  eq(bal.balance, 12500, 'رصيده');
  eq(bal.free, 10000, 'رأس المال رجع حر بعد الإغلاق');
  eq(bal.captainEarned, 1250, 'الكابتن');
  eq(bal.companyEarned, 1250, 'الشركة');
});

/* 10 */
test('حصة الشركة بتتسجل مستند إيراد kind=income ref=PARTNER-SHARE', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 10000);
  var beforeDocs = b.docs.length;
  var r = closeDeal(b, 'D-1', 18000, 12000, 1000);
  eq(r.book.docs.length, beforeDocs + 1, 'مستند واحد اتسجل');
  var doc = r.book.docs[r.book.docs.length - 1];
  eq(doc.kind, 'income', 'نوع المستند');
  eq(doc.ref, 'PARTNER-SHARE', 'المرجع');
  eq(doc.dealId, 'D-1', 'مرتبط بالصفقة');
  near(doc.lines[0].price, 1250, 'مبلغ الحصة');
  eq(doc.pay.length, 0, 'مفيش حركة خزنة (فلوس الصفقة بره الدفتر)');
  var back = ok(FP.toCompanyIncome(r.book, 'D-1')).ok;
  eq(back.id, doc.id, 'toCompanyIncome بيرجّع نفس المستند');
});

/* 11 */
test('الصفقة الخسرانة بتترفض، والصفقة اللي ربحها صفر بتتقفل من غير أنصبة', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 5000);
  err(FP.closeDeal(b, 'D-1', { revenue: 100, cogs: 150, expenses: 0, date: '2026-12-05' }), 'خسرانة');
  var r = closeDeal(b, 'D-1', 1000, 800, 200);
  eq(r.ok.shares.net, 0, 'ربح صفر');
  eq(r.ok.doc, null, 'مفيش مستند إيراد بمبلغ صفر');
  eq(r.ok.deal.status, 'closed', 'الصفقة اتقفلت');
  eq(FP.partnerBalances(r.book, w.id).profitEarned, 0, 'مفيش أرباح');
  err(FP.toCompanyIncome(r.book, 'D-1'), 'مفيش مستند');
});

/* 12 */
test('الصفقة مابتتقفلش مرتين', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 5000);
  var r = closeDeal(b, 'D-1', 6000, 4500, 0);
  err(FP.closeDeal(r.book, 'D-1', { revenue: 9000, cogs: 1, expenses: 0, date: '2026-12-06' }), 'مابتتقفلش مرتين');
  err(FP.closeDeal(b, 'D-999', { revenue: 1, cogs: 0, expenses: 0, date: '2026-12-06' }), 'مش موجودة');
});

/* 13 */
test('أرقام سالبة أو ناقصة في إغلاق الصفقة بتترفض', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 5000);
  err(FP.closeDeal(b, 'D-1', { revenue: -5, cogs: 0, expenses: 0, date: '2026-12-05' }), 'الإيراد');
  err(FP.closeDeal(b, 'D-1', { revenue: 100, cogs: -1, expenses: 0, date: '2026-12-05' }), 'تكلفة البضاعة');
  err(FP.closeDeal(b, 'D-1', { revenue: 100, cogs: 0, expenses: -1, date: '2026-12-05' }), 'مصاريف');
  err(FP.closeDeal(b, 'D-1', { revenue: 100, cogs: 0, expenses: 0, date: '5-12-2026' }), 'YYYY-MM-DD');
});

/* 14 */
test('سحب أرباح أكبر من المتاح بيترفض', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 10000);
  b = closeDeal(b, 'D-1', 18000, 12000, 1000).book;   // أرباح 2,500
  err(FP.withdrawProfit(b, w.id, { amount: 2500.01, date: '2026-12-06' }), 'الأرباح المتاحة');
  var r = ok(FP.withdrawProfit(b, w.id, { amount: 2500, date: '2026-12-06' }));
  eq(FP.partnerBalances(r.book, w.id).availableProfit, 0, 'الأرباح المتاحة بعد السحب');
  eq(FP.partnerBalances(r.book, w.id).balance, 10000, 'الرصيد بعد السحب');
  err(FP.withdrawProfit(r.book, w.id, { amount: 1, date: '2026-12-07' }), 'الأرباح المتاحة');
  err(FP.withdrawProfit(r.book, w.id, { amount: 0, date: '2026-12-07' }), 'أكبر من صفر');
});

/* 15 */
test('تراكم الأرباح بيحوّلها لرأس مال من غير ما الرصيد يتغيّر', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 10000);
  b = closeDeal(b, 'D-1', 18000, 12000, 1000).book;   // أرباح 2,500
  var r = ok(FP.compoundProfit(b, w.id, { amount: 2000, date: '2026-12-07' }));
  var bal = FP.partnerBalances(r.book, w.id);
  eq(bal.capital, 12000, 'رأس المال زاد');
  eq(bal.profitCompounded, 2000, 'المتراكم');
  eq(bal.availableProfit, 500, 'المتاح بعد التراكم');
  eq(bal.balance, 12500, 'الرصيد زي ما هو');
  eq(r.ok.delta, 0, 'تأثير التراكم على الرصيد صفر');
  eq(r.ok.kind, 'compound', 'نوع الحركة');
  err(FP.compoundProfit(r.book, w.id, { amount: 501, date: '2026-12-08' }), 'الأرباح المتاحة');
});

/* 16 */
test('سحب من رأس المال محدود بالرصيد الحر (المشحون في صفقات)', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 7000);
  err(FP.withdrawCapital(b, w.id, { amount: 3000.01, date: '2026-12-06' }), 'رأس المال الحر');
  var r = ok(FP.withdrawCapital(b, w.id, { amount: 3000, date: '2026-12-06' }));
  eq(FP.partnerBalances(r.book, w.id).capital, 7000, 'رأس المال بعد السحب');
  eq(FP.partnerBalances(r.book, w.id).free, 0, 'الحر بعد السحب');
  eq(FP.partnerBalances(r.book, w.id).balance, 7000, 'الرصيد');
});

/* 17 */
test('إغلاق الحساب بيترفض لو فيه صفقة مفتوحة', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 4000);
  err(FP.closePartner(b, w.id, { date: '2026-12-20' }), 'صفقة مفتوحة');
  var r = closeDeal(b, 'D-1', 6000, 4000, 500, '2026-12-10');
  ok(FP.closePartner(r.book, w.id, { date: '2026-12-20' }));
});

/* 18 */
test('إغلاق الحساب بيرجّع الأصل والأرباح المتبقية والرصيد بيقفل على صفر', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 10000);
  b = closeDeal(b, 'D-1', 18000, 12000, 1000).book;    // أرباح 2,500
  b = ok(FP.withdrawProfit(b, w.id, { amount: 1000, date: '2026-12-06' })).book;
  var r = ok(FP.closePartner(b, w.id, { date: '2026-12-20' }));
  eq(r.ok.capitalReturned, 10000, 'رأس المال المرجّع');
  eq(r.ok.profitPaid, 1500, 'الأرباح المتبقية');
  eq(r.ok.totalPaid, 11500, 'إجمالي اللي اتصرف');
  var bal = FP.partnerBalances(r.book, w.id);
  eq(bal.balance, 0, 'الرصيد بعد الإغلاق');
  eq(bal.capital, 0, 'رأس المال');
  eq(bal.status, 'closed', 'الحالة');
  err(FP.closePartner(r.book, w.id, { date: '2026-12-21' }), 'مقفول بالفعل');
  err(FP.withdrawProfit(r.book, w.id, { amount: 1, date: '2026-12-21' }), 'مقفول');
  err(FP.allocateToDeal(r.book, w.id, { dealId: 'D-9', capital: 1, date: '2026-12-21' }), 'مقفول');
});

/* 19 */
test('كشف الحساب: كل حركة بتاريخها ورصيد جاري، والرصيد النهائي = رصيد الشريك', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 10000, '2026-12-02');
  b = closeDeal(b, 'D-1', 18000, 12000, 1000, '2026-12-05').book;
  b = alloc(b, w.id, 'D-2', 8000, '2026-12-06');
  b = closeDeal(b, 'D-2', 15000, 10000, 1000, '2026-12-09').book;
  b = ok(FP.withdrawProfit(b, w.id, { amount: 1500, date: '2026-12-10' })).book;
  b = ok(FP.compoundProfit(b, w.id, { amount: 2000, date: '2026-12-12' })).book;
  b = ok(FP.withdrawCapital(b, w.id, { amount: 5000, date: '2026-12-15' })).book;

  var st = ok(FP.partnerStatement(b, w.id)).ok;
  var kinds = st.moves.map(function (m) { return m.kind; });
  eq(kinds.join(','), 'capital_in,deal_profit,deal_profit,withdraw_profit,compound,withdraw_capital', 'ترتيب الحركات بالتاريخ');
  var last = st.moves[st.moves.length - 1];
  eq(last.balance, FP.partnerBalance(FP.partnerById(b, w.id)), 'الرصيد النهائي في الكشف = رصيد الشريك');
  eq(last.balance, 8000, 'الرصيد النهائي');
  st.moves.forEach(function (m) {
    if (m.balance < 0) throw new Error('رصيد سالب في الكشف عند ' + m.kind);
    if (Math.abs(m.balance * 100 - Math.round(m.balance * 100)) > 1e-9) throw new Error('رصيد بكسر قرش: ' + m.balance);
  });
  eq(st.summary.capital, 7000, 'رأس المال في الملخص');
  eq(st.summary.profitEarned, 4500, 'إجمالي الأرباح');
  eq(st.summary.profitWithdrawn, 1500, 'إجمالي المسحوب');
  eq(st.summary.profitCompounded, 2000, 'المتراكم');
  eq(st.summary.availableProfit, 1000, 'المتاح');
  eq(st.summary.balance, 8000, 'الرصيد');
  eq(st.deals.length, 2, 'الصفقات في الكشف');
  eq(st.moves[2].amount, 2000, 'ربح الصفقة التانية');
});

/* 20 */
test('ملخص كل الشركاء السريعين + الإجماليات', function () {
  var w = withPartner(10000);
  var add2 = ok(FP.addFastPartner(w.book, { name: 'هدى', capital: 6000, date: '2026-12-01' }));
  var b = alloc(add2.book, w.id, 'D-1', 10000);
  b = closeDeal(b, 'D-1', 18000, 12000, 1000).book;    // 2,500 للشريك الأول
  var s = ok(FP.partnersSummary(b)).ok;
  eq(s.partners.length, 2, 'عدد الشركاء');
  eq(s.totals.partners, 2, 'إجمالي الشركاء');
  eq(s.totals.active, 2, 'النشطين');
  eq(s.totals.capital, 16000, 'إجمالي رأس المال');
  eq(s.totals.balance, 18500, 'إجمالي الأرصدة');
  eq(s.totals.profitEarned, 2500, 'إجمالي الأرباح');
  eq(s.totals.companyEarned, 1250, 'إجمالي حصة الشركة');
  var second = s.partners.filter(function (p) { return p.name === 'هدى'; })[0];
  eq(second.balance, 6000, 'رصيد الشريك التاني');
  eq(second.profitEarned, 0, 'مفيش أرباح للشريك التاني');
});

/* 21 */
test('دقة التقريب: مجموع الأنصبة = الربح الصافي بالظبط والفرق على الشركة', function () {
  var cases = [333.33, 1000.01, 0.03, 0.01, 1234.57, 99999.99, 7.77, 5000];
  cases.forEach(function (net) {
    var s = FP.splitProfit(net);
    eq(FP.r2(s.partner + s.captain + s.company), FP.r2(net), 'مجموع الأنصبة للربح ' + net);
    eq(s.net, FP.r2(net), 'الربح الصافي نفسه ' + net);
    [s.partner, s.captain, s.company].forEach(function (v) {
      if (Math.abs(v * 100 - Math.round(v * 100)) > 1e-9) throw new Error('نصيب بكسر قرش: ' + v);
    });
  });
  var s1 = FP.splitProfit(333.33);
  eq(s1.partner, 166.67, 'نصيب الشريك 333.33');
  eq(s1.captain, 83.33, 'نصيب الكابتن 333.33');
  eq(s1.company, 83.33, 'حصة الشركة 333.33 (شايلة فرق التقريب)');
  /* الفرق مش بيروح لحساب حد تاني غير الشركة */
  var s2 = FP.splitProfit(1000.01);
  eq(s2.partner, 500.01, 'نصيب الشريك 1000.01');
  eq(s2.captain, 250, 'نصيب الكابتن 1000.01');
  eq(s2.company, 250, 'حصة الشركة 1000.01');
});

/* 22 */
test('صفقة بأرقام كسرية: الأنصبة والمستند بنفس القرش', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 10000);
  var r = closeDeal(b, 'D-1', 3333.33, 2000, 0);
  eq(r.ok.shares.net, 1333.33, 'الربح الصافي');
  eq(FP.r2(r.ok.shares.partner + r.ok.shares.captain + r.ok.shares.company), 1333.33, 'مجموع الأنصبة');
  eq(r.ok.doc.lines[0].price, r.ok.shares.company, 'مستند الشركة = حصة الشركة');
  eq(FP.partnerBalances(r.book, w.id).profitEarned, r.ok.shares.partner, 'أرباح الشريك = نصيبه');
});

/* 23 */
test('الدورة الكاملة: شريك يدخل، صفقتين ورا بعض، سحب، تراكم، إغلاق', function () {
  var w = withPartner(10000);
  var b = w.book;

  b = alloc(b, w.id, 'D-1', 10000, '2026-12-02');
  b = closeDeal(b, 'D-1', 18000, 12000, 1000, '2026-12-05').book;      // ربح 5,000 → 2,500
  b = alloc(b, w.id, 'D-2', 8000, '2026-12-06');
  b = closeDeal(b, 'D-2', 15000, 10000, 1000, '2026-12-09').book;      // ربح 4,000 → 2,000
  b = ok(FP.withdrawProfit(b, w.id, { amount: 1500, date: '2026-12-10' })).book;
  b = ok(FP.compoundProfit(b, w.id, { amount: 2000, date: '2026-12-12' })).book;

  var mid = FP.partnerBalances(b, w.id);
  eq(mid.capital, 12000, 'رأس المال بعد التراكم');
  eq(mid.balance, 14500 - 1500, 'الرصيد بعد السحب والتراكم');
  eq(mid.availableProfit, 1000, 'المتاح');
  eq(mid.allocated, 0, 'مفيش محجوز');

  var r = ok(FP.closePartner(b, w.id, { date: '2026-12-20' }));
  eq(r.ok.totalPaid, 13000, 'اللي استلمه الشريك في الآخر (12,000 رأس مال + 1,000 أرباح)');
  var end = FP.partnerBalances(r.book, w.id);
  eq(end.balance, 0, 'الرصيد صفر');
  eq(end.status, 'closed', 'الحساب مقفول');

  var st = ok(FP.partnerStatement(r.book, w.id)).ok;
  eq(st.moves[st.moves.length - 1].kind, 'close', 'آخر حركة إغلاق');
  eq(st.moves[st.moves.length - 1].balance, 0, 'آخر رصيد صفر');
  eq(r.book.docs.filter(function (d) { return d.kind === 'income'; }).length, 2, 'مستندي إيراد للشركة');
  var docsTotal = r.book.docs.filter(function (d) { return d.kind === 'income'; })
    .reduce(function (s, d) { return s + d.lines[0].price; }, 0);
  eq(FP.r2(docsTotal), 2250, 'إجمالي حصة الشركة من الصفقتين');
});

/* 24 */
test('مفيش رصيد سالب في أي لحظة على طول الدورة', function () {
  var w = withPartner(5000);
  var b = alloc(w.book, w.id, 'D-1', 5000);
  b = closeDeal(b, 'D-1', 9000, 6000, 500, '2026-12-05').book;   // ربح 2,500 → 1,250
  b = ok(FP.withdrawCapital(b, w.id, { amount: 5000, date: '2026-12-06' })).book;
  var st = ok(FP.partnerStatement(b, w.id)).ok;
  st.moves.forEach(function (m) { if (m.balance < 0) throw new Error('رصيد سالب: ' + m.kind + ' = ' + m.balance); });
  eq(st.summary.balance, 1250, 'الرصيد بعد سحب رأس المال كله');
  var close = ok(FP.closePartner(b, w.id, { date: '2026-12-20' }));
  eq(close.ok.totalPaid, 1250, 'استلم أرباحه بس');
});

/* 25 */
test('الصفقات في الكشف بتوضح المحجوز والمقفول', function () {
  var w = withPartner(10000);
  var b = alloc(w.book, w.id, 'D-1', 4000);
  b = closeDeal(b, 'D-1', 6000, 4000, 500, '2026-12-05').book;
  b = alloc(b, w.id, 'D-2', 3000, '2026-12-06');
  var st = ok(FP.partnerStatement(b, w.id)).ok;
  eq(st.deals.length, 2, 'عدد الصفقات');
  var d1 = st.deals.filter(function (d) { return d.id === 'D-1'; })[0];
  var d2 = st.deals.filter(function (d) { return d.id === 'D-2'; })[0];
  eq(d1.status, 'closed', 'الصفقة الأولى مقفولة');
  eq(d1.statusAr, 'مقفولة', 'الاسم العربي');
  eq(d1.net, 1500, 'ربح الصفقة الأولى');
  eq(d2.status, 'open', 'التانية مفتوحة');
  eq(st.summary.allocated, 3000, 'المحجوز');
  eq(st.summary.free, 7000, 'الحر');
});

/* 26 */
test('الحركات المخزنة نفسها متسقة: قبل + التأثير = بعد، ومطابقة للكشف', function () {
  var w = withPartner(10000);
  var b = w.book;
  b = alloc(b, w.id, 'D-1', 10000, '2026-12-02');
  b = closeDeal(b, 'D-1', 18000, 12000, 1000, '2026-12-05').book;
  b = alloc(b, w.id, 'D-2', 6000, '2026-12-06');
  b = closeDeal(b, 'D-2', 9000, 6000, 500, '2026-12-09').book;
  b = ok(FP.withdrawProfit(b, w.id, { amount: 500, date: '2026-12-10' })).book;
  b = ok(FP.compoundProfit(b, w.id, { amount: 300, date: '2026-12-11' })).book;
  b = ok(FP.withdrawCapital(b, w.id, { amount: 200, date: '2026-12-12' })).book;
  b = ok(FP.closePartner(b, w.id, { date: '2026-12-20' })).book;

  var moves = b.fastMoves.filter(function (m) { return m.partnerId === w.id; });
  moves.forEach(function (m) {
    eq(FP.r2(m.balanceBefore + m.delta), m.balanceAfter, 'حساب الحركة ' + m.kind);
    if (m.balanceAfter < 0) throw new Error('رصيد سالب بعد ' + m.kind);
  });
  eq(moves[0].balanceBefore, 0, 'أول حركة بتبدأ من صفر');
  var st = ok(FP.partnerStatement(b, w.id)).ok;
  eq(st.moves.length, moves.length, 'نفس عدد الحركات');
  st.moves.forEach(function (row, i) {
    eq(row.balance, moves[i].balanceAfter, 'الرصيد الجاري مطابق للمخزن عند ' + row.kind);
  });
  eq(st.summary.balance, 0, 'الرصيد بعد الإغلاق صفر');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
