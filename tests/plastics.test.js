/* GHONEIM METAL — اختبارات وحدة البلاستيك.
   تشغيل: node tests/plastics.test.js
   من غير أي مكتبات برّه node نفسه. */
var GM = require('../logic.js');
var PL = require('../plastics.js');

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
  if (String(a) !== String(b)) throw new Error((what || 'مش متساوي') + ': ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
}
function near(a, b, what) {
  if (Math.abs(Number(a) - Number(b)) > 0.005) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b);
}

/* دفتر بلاستيك جاهز: خامة عند الراجل + أسطمبة + منتج + تلات شركاء */
function book() {
  var b = GM.emptyDB('2026-12-01');
  b.meta.company = 'غنيم بلاستيك';
  b.items.push({ id: 'raw', name: 'بولي امايد', unit: 'كجم', buy: 0, price: 0, cost: 0, types: [] });
  b.items.push({ id: 'valve', name: 'مفتاح بوتاجاز بلاستيك', unit: 'قطعة', buy: 0, price: 0, cost: 0, types: [] });
  b.items.push({ id: 'set3', name: 'طقم مفاتيح', unit: 'طقم', buy: 0, price: 0, cost: 0, types: [],
    recipe: [{ itemId: 'valve', qty: 3 }] });
  b.whs.push({ id: 'inj', name: 'عند الراجل', kind: 'other', party: 'ورشة الحقن' });
  /* ١٠٠ كجم خامة اتشترت بـ 120 ج.م/كجم ودخلت مخزني، و٨٠ كجم اتبعتوا للراجل */
  b.moves.push({ id: 'm1', date: '2026-12-02', itemId: 'raw', whId: 'w1', qty: 100, cost: 120, kind: 'grn' });
  b.moves.push({ id: 'm2', date: '2026-12-03', itemId: 'raw', whId: 'w1', qty: -80, cost: 120, kind: 'transfer-out' });
  b.moves.push({ id: 'm3', date: '2026-12-03', itemId: 'raw', whId: 'inj', qty: 80, cost: 120, kind: 'transfer-in' });
  ok(PL.saveProduct(b, { name: 'مفتاح بوتاجاز', valveItemId: 'valve', rawItemId: 'raw', ownWhId: 'w1' }), 'حفظ المنتج');
  ok(PL.saveMould(b, { name: 'أسطمبة المفتاح', cost: 45000, date: '2026-12-01' }), 'حفظ الأسطمبة');
  return b;
}
function pid(b) { return PL.product(b).id; }
function mid(b) { return PL.mould(b, PL.moulds(b)[0].id).id; }

console.log('\n— الإعداد —');
test('منتج من غير صنف مفتاح بيترفض', function () {
  var b = GM.emptyDB('2026-12-01');
  b.items.push({ id: 'raw', name: 'خامة', unit: 'كجم' });
  err(PL.saveProduct(b, { name: 'مفتاح', rawItemId: 'raw' }), 'صنف المفتاح');
});
test('مفتاح وخامة نفس الصنف بيترفض', function () {
  var b = GM.emptyDB('2026-12-01');
  b.items.push({ id: 'x', name: 'حاجة', unit: 'قطعة' });
  err(PL.saveProduct(b, { name: 'مفتاح', valveItemId: 'x', rawItemId: 'x' }), 'نفس الصنف');
});
test('نسبة هالك ١٠٠٪ أو أكتر بتترفض', function () {
  var b = book();
  err(PL.saveProduct(b, { id: pid(b), name: 'مفتاح', valveItemId: 'valve', rawItemId: 'raw', wastagePct: 100 }), 'أقل من 100');
});
test('منتج محفوظ بيرجع بنفس الأصناف', function () {
  var b = book(), p = PL.product(b);
  eq(p.valveItemId, 'valve'); eq(p.rawItemId, 'raw'); eq(p.ownWhId, 'w1');
});
test('مخزن المحقن لازم يكون «عند الغير»', function () {
  var b = book();
  err(PL.addRun(b, { productId: pid(b), injectorWhId: 'w1', kgIssued: 10, qtyProduced: 100 }), 'عند الغير');
});

console.log('\n— التشغيلة —');
test('تشغيلة بتطلع تكلفة المفتاح والجرامات والهالك صح', function () {
  var b = book();
  var r = ok(PL.addRun(b, { date: '2026-12-05', productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 }), 'تشغيلة');
  /* خامة ٢٠ × ١٢٠ = ٢٤٠٠ + تشغيل ٣٠٠ = ٢٧٠٠ ÷ ١٠٠٠ = ٢.٧٠ للمفتاح */
  near(r.materialCost, 2400, 'تكلفة الخامة');
  near(r.directCost, 2700, 'التكلفة المباشرة');
  near(r.costPerValve, 2.7, 'تكلفة المفتاح');
  /* (٢٠ − ١) كجم × ١٠٠٠ ÷ ١٠٠٠ مفتاح = ١٩ جرام */
  near(r.gramsPerValve, 19, 'جرام في المفتاح');
  near(r.wastagePct, 5, 'نسبة الهالك');
  eq(r.costIncomplete, false, 'التكلفة كاملة');
});
test('التشغيلة بتنقص الخامة عند الراجل وتزوّد المفتاح في مخزني', function () {
  var b = book();
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 }));
  near(PL.physicalAt(b, 'raw', 'inj'), 60, 'الخامة عند الراجل');
  near(PL.physicalAt(b, 'valve', 'w1'), 1000, 'المفتاح في مخزني');
  near(PL.physicalAt(b, 'raw', 'w1'), 20, 'الخامة في مخزني');
});
test('تشغيلة من غير خامة كفاية عند الراجل بتترفض برسالة فيها الرصيد', function () {
  var b = book();
  err(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 90, qtyProduced: 1000 }), 'أقل من كده');
});
test('هالك أكبر من الخامة بيتخد بالظبط', function () {
  var b = book();
  err(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 10, qtyProduced: 100, wastageKg: 10 }), 'أكبر من الخامة');
});
test('كمية صفر أو كيلو صفر بيترفضوا', function () {
  var b = book();
  err(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 0, qtyProduced: 100 }), 'كيلو الخامة');
  err(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 5, qtyProduced: 0 }), 'عدد المفاتيح');
});
test('تشغيلة بخامة من غير سعر بتتعلّم «تكلفتها ناقصة» مش بتخترع رقم', function () {
  var b = book();
  /* نفس الحركات بس من غير تكلفة: الخامة موجودة عند الراجل وسعرها مش مسجّل */
  b.moves.forEach(function (m) { if (m.itemId === 'raw') m.cost = 0; });
  b.items[0].buy = 0; b.items[0].cost = 0;
  var r = ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 5, qtyProduced: 100, runCost: 50 }));
  near(r.costPerValve, 0.5, 'التكلفة = التشغيل بس');
  eq(r.costIncomplete, true, 'معلّمة ناقصة');
});
test('رقم التشغيلة بيتزود لوحده ومفيش تكرار', function () {
  var b = book();
  var a = ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 10, qtyProduced: 500 }));
  var c = ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 10, qtyProduced: 500 }));
  eq(a.no, 'PL-00001'); eq(c.no, 'PL-00002');
});
test('المستند بيتسجل في دفتر الشركة بنوع plastics', function () {
  var b = book();
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 10, qtyProduced: 500 }));
  var d = b.docs.filter(function (x) { return x.kind === 'plastics'; })[0];
  if (!d) throw new Error('مفيش مستند تشغيلة في الدفتر');
  eq(d.no, 'PL-00001'); near(d.lines[0].qty, 500); eq(d.lines[0].itemId, 'valve');
});

console.log('\n— المتوسطات والمخزون —');
test('المتوسط بيتحسب مرجّح بالكمية مش متوسط الأرقام', function () {
  var b = book();
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 10, qtyProduced: 1000, wastageKg: 0.5, runCost: 0 }));  /* 9.5 جرام */
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 30, qtyProduced: 1000, wastageKg: 1.5, runCost: 0 }));  /* 28.5 جرام */
  var av = PL.averages(b, pid(b));
  near(av.grams, 19, 'المتوسط المرجّح للجرام');
  eq(av.count, 2); eq(av.settled, true, 'متوسط مستقر بعد تشغيلتين');
});
test('تشغيلة واحدة لسه مايعتبرش متوسط مستقر', function () {
  var b = book();
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 10, qtyProduced: 500 }));
  eq(PL.averages(b, pid(b)).settled, false);
});
test('المخزون بيوري الخامة عندي وعند الراجل والمفتاح الجاهز', function () {
  var b = book();
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 }));
  var st = PL.stock(b, pid(b));
  near(st.ownKg, 20, 'خامة عندي'); near(st.valves, 1000, 'مفتاح جاهز');
  eq(st.inj.length, 1); near(st.inj[0].kg, 60, 'خامة عند الراجل');
  near(st.inj[0].costPerKg, 120, 'تكلفة الكيلو عند الراجل');
});
test('الخامة اللي عند الراجل بتعمل كام مفتاح تقريبًا', function () {
  var b = book();
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 }));
  /* ٦٠ كجم × ١٠٠٠ × (١ − ٥٪) ÷ ١٩ جرام = ٣٠٠٠ مفتاح */
  eq(PL.estimateValves(b, pid(b), 60), 3000);
});

console.log('\n— البيع والمقارنة —');
test('متوسط سعر البيع بيتحسب من الفواتير', function () {
  var b = book();
  b.docs.push({ id: 'd1', kind: 'invoice', no: 'INV-1', date: '2026-12-10', partnerId: '', status: 'posted',
    lines: [{ itemId: 'valve', qty: 1000, price: 5 }], pay: [] });
  b.docs.push({ id: 'd2', kind: 'invoice', no: 'INV-2', date: '2026-12-11', partnerId: '', status: 'posted',
    lines: [{ itemId: 'valve', qty: 500, price: 8 }], pay: [] });
  var s = PL.sales(b, pid(b));
  near(s.qty, 1500, 'الكمية المبيعة');
  near(s.avgPrice, 6, 'متوسط سعر البيع');
  eq(s.invoices, 2);
});
test('فاتورة معكوسة مابتتحسبش في متوسط البيع', function () {
  var b = book();
  b.docs.push({ id: 'd1', kind: 'invoice', no: 'INV-1', date: '2026-12-10', lines: [{ itemId: 'valve', qty: 1000, price: 5 }], reversed: true });
  eq(PL.sales(b, pid(b)).qty, 0);
});
test('بيع الأطقم اللي فيها المفتاح بيتعدّ لوحده', function () {
  var b = book();
  b.docs.push({ id: 'd1', kind: 'invoice', no: 'INV-1', date: '2026-12-10', lines: [{ itemId: 'set3', qty: 10, price: 40 }] });
  var s = PL.sales(b, pid(b));
  near(s.setQty, 10, 'عدد الأطقم');
  eq(s.setNames[0], 'طقم مفاتيح');
  eq(s.avgPrice, 0, 'مفيش بيع مباشر فمفيش متوسط سعر للمفتاح');
});

console.log('\n— الشركاء والتوزيع —');
function withPartners(b) {
  ok(PL.savePartners(b, [{ name: 'محمد', share: 33.34 }, { name: 'رضا', share: 33.33 }, { name: 'شيرين', share: 33.33 }]), 'حفظ الشركاء');
  return b;
}
test('الأنصبة لازم تجمع ١٠٠٪', function () {
  var b = book();
  err(PL.savePartners(b, [{ name: 'أ', share: 50 }, { name: 'ب', share: 40 }]), '100%');
});
test('اسم مكرر أو نصيب صفر بيترفض', function () {
  var b = book();
  err(PL.savePartners(b, [{ name: 'أ', share: 50 }, { name: 'أ', share: 50 }]), 'مكرر');
  err(PL.savePartners(b, [{ name: 'أ', share: 0 }, { name: 'ب', share: 100 }]), 'أكبر من صفر');
});
test('التوزيع بيتقسم بالأنصبة والمجموع بيساوي المبلغ بالظبط', function () {
  var b = withPartners(book());
  var d = ok(PL.distribute(b, { date: '2026-12-20', amount: 1000 }), 'توزيع');
  var sum = d.lines.reduce(function (s, l) { return s + l.amount; }, 0);
  near(sum, 1000, 'مجموع الأنصبة = المبلغ');
  near(d.lines[0].amount, 333.4, 'نصيب محمد');
  near(d.lines[1].amount, 333.3, 'نصيب رضا');
});
test('التوزيع من غير شركاء مرفوض', function () {
  var b = book();
  err(PL.distribute(b, { amount: 500 }), 'حدّد الشركاء');
});
test('مبلغ صفر أو سالب مرفوض', function () {
  var b = withPartners(book());
  err(PL.distribute(b, { amount: 0 }), 'أكبر من صفر');
});
test('الأرصدة بتجمع الحقوق والتحويلات', function () {
  var b = withPartners(book());
  var d = ok(PL.distribute(b, { amount: 1000 }));
  var bl = PL.balances(b);
  eq(bl.partners.length, 3);
  near(bl.total, 1000, 'إجمالي الحقوق');
  near(bl.partners[0].available, 333.4, 'متاح محمد');
});
test('تحويل أرباح بين شريكين بينقص من واحد ويزوّد في التاني', function () {
  var b = withPartners(book());
  var d = ok(PL.distribute(b, { amount: 1000 }));
  var ids = b.plastics.partners.map(function (x) { return x.id; });
  ok(PL.transfer(b, { date: '2026-12-21', fromId: ids[1], toId: ids[2], amount: 333.3 }), 'تحويل');
  var bl = PL.balances(b);
  near(bl.partners[1].available, 0, 'رضا بعد التحويل');
  near(bl.partners[2].available, 666.6, 'شيرين بعد التحويل');
  near(bl.total, 1000, 'الإجمالي ماتغيّرش');
});
test('تحويل أكبر من المتاح بيترفض', function () {
  var b = withPartners(book());
  ok(PL.distribute(b, { amount: 300 }));
  var ids = b.plastics.partners.map(function (x) { return x.id; });
  err(PL.transfer(b, { fromId: ids[0], toId: ids[1], amount: 500 }), 'المتاح');
});
test('تحويل لنفس الشريك مرفوض', function () {
  var b = withPartners(book());
  var ids = b.plastics.partners.map(function (x) { return x.id; });
  err(PL.transfer(b, { fromId: ids[0], toId: ids[0], amount: 10 }), 'شريكين مختلفين');
});
test('تعليم «اتصرف» بينقص المتاح', function () {
  var b = withPartners(book());
  var d = ok(PL.distribute(b, { amount: 1000 }));
  var pid0 = d.lines[0].partnerId;
  ok(PL.markPaid(b, d.id, pid0, true));
  var row = PL.balances(b).partners.filter(function (x) { return x.id === pid0; })[0];
  near(row.available, 0, 'المتاح بعد الصرف');
  near(row.paid, 333.4, 'المصروف');
});

console.log('\n— العكس —');
test('عكس التشغيلة بيرجّع المخزون زي ما كان', function () {
  var b = book();
  var r = ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 }));
  ok(PL.reverseRun(b, r.id), 'عكس');
  near(PL.physicalAt(b, 'raw', 'inj'), 80, 'الخامة رجعت للراجل');
  near(PL.physicalAt(b, 'valve', 'w1'), 0, 'المفتاح خرج من مخزني');
  eq(PL.runs(b).length, 0, 'التشغيلة مابقتش محسوبة');
  var doc = b.docs.filter(function (x) { return x.id === r.id; })[0];
  eq(doc.reversed, true, 'المستند معكوس');
});
test('عكس مرتين مرفوض', function () {
  var b = book();
  var r = ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000 }));
  ok(PL.reverseRun(b, r.id));
  err(PL.reverseRun(b, r.id), 'معكوسة بالفعل');
});
test('عكس تشغيلة اتباع مفتاحها كله مرفوض', function () {
  var b = book();
  var r = ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000 }));
  b.moves.push({ id: 's1', date: '2026-12-09', itemId: 'valve', whId: 'w1', qty: -1000, cost: 2.4, kind: 'delivery' });
  err(PL.reverseRun(b, r.id), 'فيه مبيعات');
});

console.log('\n— مصاريف الأسطمبة —');
test('صيانة وتشغيل بيتجمعوا على الأسطمبة لوحدهم', function () {
  var b = book();
  ok(PL.addMouldCost(b, { mouldId: mid(b), type: 'maintenance', amount: 1500, date: '2026-12-06', docId: 'e1', docNo: 'EX-1' }));
  ok(PL.addMouldCost(b, { mouldId: mid(b), type: 'running', amount: 500, date: '2026-12-07', docId: 'e2', docNo: 'EX-2' }));
  var c = PL.mouldCosts(b, mid(b));
  near(c.maintenance, 1500, 'صيانة'); near(c.running, 500, 'تشغيل'); near(c.total, 2000, 'الإجمالي');
});
test('مصروف أسطمبة بصفر أو سالب مرفوض', function () {
  var b = book();
  err(PL.addMouldCost(b, { mouldId: mid(b), type: 'running', amount: 0 }), 'أكبر من صفر');
});

console.log('\n— الإكسل —');
test('شيتات البلاستيك بتطلع شيتين وفيها أرقام المخزون', function () {
  var b = book();
  ok(PL.addRun(b, { productId: pid(b), injectorWhId: 'inj', kgIssued: 20, qtyProduced: 1000, wastageKg: 1, runCost: 300 }));
  var sh = PL.sheets(b);
  eq(sh.length, 2);
  eq(sh[0].name, 'البلاستيك'); eq(sh[1].name, 'تشغيلات البلاستيك');
  eq(sh[1].rows.length > 2, true, 'فيها سطر تشغيلة');
});
test('شيت البلاستيك بيشتغل حتى قبل ما المنتج يتظبط', function () {
  var b = GM.emptyDB('2026-12-01');
  var sh = PL.sheets(b);
  eq(sh.length, 1);
});

console.log('\n' + pass + ' عدّت، ' + fail + ' فشلت');
if (fail) { failures.forEach(function (f) { console.log(' - ' + f.name + ': ' + f.msg); }); process.exit(1); }
