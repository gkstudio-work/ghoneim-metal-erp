/* GHONEIM METAL — اختبارات ترقية عروض الأسعار القديمة.
   تشغيل: node tests/migrate-quotes.test.js
   من غير أي مكتبات برّه node نفسه. */
var fs = require('fs');
var os = require('os');
var path = require('path');
var GM = require('../logic.js');
var Q = require('../quotes.js');
var MQ = require('../migrate-quotes.js');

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

/* دفتر فيه عروض بالشكل القديم بتاع logic.js */
function legacyBook() {
  var b = Q.emptyBook('2026-12-01');
  b.items.push({ id: 'i1', name: 'حامل اوني زهر — جانبي', tax: true });
  b.items.push({ id: 'i2', name: 'حامل اوني زهر — وسط', tax: false });
  b.partners.push({ id: 'p2', kind: 'customer', name: 'شركية يونيفيرسل' });
  b.settings = { taxRate: 14 };
  b.docs.push({
    id: 'd-q1', kind: 'quotation', no: 'QT-00001', date: '2026-11-10', partnerId: 'p2', status: 'open',
    lines: [{ id: 'l1', itemId: 'i1', qty: 10, price: 100 }, { id: 'l2', itemId: 'i2', qty: 2, price: 250 }]
  });
  b.docs.push({
    id: 'd-q2', kind: 'quotation', no: 'QT-00002', date: '2026-11-12', partnerId: 'p2', status: 'closed',
    convertedTo: 'SO-00005',
    lines: [{ id: 'l3', itemId: 'i1', qty: 4, price: 90 }]
  });
  b.docs.push({
    id: 'so5', kind: 'sale', no: 'SO-00005', date: '2026-11-13', partnerId: 'p2', status: 'open',
    lines: [{ id: 'sl1', itemId: 'i1', qty: 4, price: 90 }]
  });
  b.seq.QT = 2;
  return b;
}
function qdoc(b, no) { return b.docs.filter(function (d) { return d.kind === 'quotation' && d.no === no; })[0]; }

console.log('— ترقية عروض الأسعار: الأساسيات —');

test('الدفتر الأصلي مابيتغيّرش خالص', function () {
  var b = legacyBook();
  var before = snap(b);
  MQ.migrateQuotes(b);
  eq(snap(b), before, 'الدفتر زي ما هو');
});

test('مفيش عروض = مفيش داتا ومفيش ملف', function () {
  var b = Q.emptyBook('2026-12-01');
  var r = MQ.migrateQuotes(b);
  eq(r.noData, true, 'مفيش داتا');
  if (!r.message) throw new Error('مفيش رسالة');
});

test('دفتر مش صالح بيترفض', function () {
  err(MQ.migrateQuotes({}), 'docs');
  err(MQ.migrateQuotes(null), 'الملف');
});

test('open بتبقى مسودة و closed بتبقى محوّل', function () {
  var r = ok(MQ.migrateQuotes(legacyBook()));
  eq(qdoc(r.book, 'QT-00001').status, 'draft', 'المفتوح بقى مسودة');
  eq(qdoc(r.book, 'QT-00002').status, 'converted', 'المقفول بقى محوّل');
  eq(r.report.migrated, 2, 'عدد المترقّي');
});

test('العروض المترقّية بتفضل مفتوحة من غير تاريخ انتهاء', function () {
  var r = ok(MQ.migrateQuotes(legacyBook()));
  var d = qdoc(r.book, 'QT-00001');
  eq(d.expiryDate, '', 'مفيش تاريخ انتهاء');
  eq(d.validDays, null, 'مفيش صلاحية');
  eq(Q.isExpired(Q.quoteById(r.book, d.id), '2031-01-01'), false, 'مابتنتهيش');
});

test('الترقية مابتغيّرش أي إجمالي', function () {
  var b = legacyBook();
  var before = b.docs.filter(function (d) { return d.kind === 'quotation'; }).map(function (d) { return MQ.oldTotal(d); });
  var r = ok(MQ.migrateQuotes(b));
  var after = r.book.docs.filter(function (d) { return d.kind === 'quotation'; }).map(function (d) { return GM.docTotal(d); });
  eq(after.length, before.length, 'عدد العروض');
  for (var i = 0; i < before.length; i++) near(after[i], before[i], 'إجمالي العرض ' + (i + 1));
  near(r.report.totalsBefore, r.report.totalsAfter, 'إجمالي التقرير');
});

test('الضريبة بتتسجل صفر على البنود القديمة عشان الإجمالي مايتغيّرش', function () {
  var r = ok(MQ.migrateQuotes(legacyBook()));
  var d = qdoc(r.book, 'QT-00001');
  eq(d.lines[0].taxRate, 0, 'نسبة الضريبة على البند');
  eq(d.taxAmt, 0, 'ضريبة المستند');
  eq(Q.quoteTotals(r.book, d.id).tax, 0, 'الوحدة مابتحسبش ضريبة');
  eq(Q.quoteTotals(r.book, d.id).total, 1500, 'الإجمالي زي ما هو');
});

test('مفيش مستندات اتشالت ولا اتضافت', function () {
  var b = legacyBook();
  var r = ok(MQ.migrateQuotes(b));
  eq(r.book.docs.length, b.docs.length, 'عدد المستندات');
  eq(r.book.moves.length, b.moves.length, 'عدد حركات المخزن');
});

console.log('— ترقية عروض الأسعار: التحويلات والترقيم —');

test('رقم أمر البيع القديم بيتحوّل لتفاصيل في conversions', function () {
  var r = ok(MQ.migrateQuotes(legacyBook()));
  var d = qdoc(r.book, 'QT-00002');
  eq(d.convertedTo, 'SO-00005', 'convertedTo نص زي ما هو');
  eq(d.conversions.length, 1, 'تحويل واحد');
  eq(d.conversions[0].soNo, 'SO-00005', 'رقم أمر البيع');
  eq(d.conversions[0].soId, 'so5', 'اتطابق مع أمر البيع الموجود');
  near(d.conversions[0].amount, 360, 'قيمة أمر البيع');
  eq(d.lines[0].converted, 4, 'الكمية اتحولت');
});

test('أمر بيع مش موجود = تحذير مش فشل', function () {
  var b = legacyBook();
  b.docs = b.docs.filter(function (d) { return d.id !== 'so5'; });
  var r = ok(MQ.migrateQuotes(b));
  eq(r.report.warnings.length, 1, 'تحذير واحد');
  if (r.report.warnings[0].indexOf('SO-00005') < 0) throw new Error('التحذير مش بيذكر أمر البيع');
  eq(qdoc(r.book, 'QT-00002').conversions[0].soId, '', 'مفيش مطابقة');
});

test('العرض المترقّى المحوّل ميتحولش تاني', function () {
  var r = ok(MQ.migrateQuotes(legacyBook()));
  err(Q.convertToSO(r.book, 'd-q2'), 'اتحول لأمر بيع بالكامل');
  eq(Q.reconcileQuotes(r.book).ok, true, 'المراجعة نضيفة');
});

test('seq.QT بيترفع لأكبر رقم عرض موجود', function () {
  var b = legacyBook();
  b.seq.QT = 0;
  var r = ok(MQ.migrateQuotes(b));
  eq(r.book.seq.QT, 2, 'الرقم اتظبط');
  eq(r.report.seqBefore, 0, 'قبل');
  eq(r.report.seqAfter, 2, 'بعد');
  var q = ok(Q.createQuote(r.book, { partnerId: 'p2', date: '2026-12-05', validDays: 10, lines: [{ itemId: 'i1', qty: 1, price: 100 }] }));
  eq(q.ok.no, 'QT-00003', 'الترقيم الجديد مابيتصادمش');
});

test('العرض المترقّى بيكمل الدورة العادية', function () {
  var r = ok(MQ.migrateQuotes(legacyBook()));
  var b = ok(Q.sendQuote(r.book, 'd-q1')).book;
  b = ok(Q.acceptQuote(b, 'd-q1')).book;
  var c = ok(Q.convertToSO(b, 'd-q1'));
  eq(c.ok.status, 'converted', 'اتحول');
  eq(c.book.docs.filter(function (d) { return d.kind === 'sale'; }).length, 2, 'أمر بيع جديد + القديم');
});

console.log('— ترقية عروض الأسعار: التكرار —');

test('تشغيل تاني مابيغيّرش حاجة (idempotent)', function () {
  var first = ok(MQ.migrateQuotes(legacyBook()));
  var before = snap(first.book);
  var second = ok(MQ.migrateQuotes(first.book));
  eq(snap(second.book), before, 'الدفتر زي ما هو بعد التانية');
  eq(second.report.migrated, 0, 'مفيش ترقية تانية');
  eq(second.report.already, 2, 'الاتنين اتخطوا');
});

test('عروض الشكل الجديد مابتتلمسش', function () {
  var b = legacyBook();
  var r0 = ok(Q.createQuote(b, { partnerId: 'p2', date: '2026-12-05', validDays: 15, lines: [{ itemId: 'i1', qty: 3, price: 120 }] }));
  var r = ok(MQ.migrateQuotes(r0.book));
  var fresh = r.book.docs.filter(function (d) { return d.kind === 'quotation' && d.no === 'QT-00003'; })[0];
  eq(fresh.expiryDate, '2026-12-20', 'الصلاحية زي ما هي');
  eq(fresh.validDays, 15, 'الأيام زي ما هي');
  eq(r.report.migrated, 2, 'بس القديم اللي اترقّى');
  eq(r.report.already, 1, 'الجديد اتخطى');
});

test('المستندات التانية مابتتلمسش', function () {
  var b = legacyBook();
  var before = snap(b.docs.filter(function (d) { return d.kind !== 'quotation'; }));
  var r = ok(MQ.migrateQuotes(b));
  eq(snap(r.book.docs.filter(function (d) { return d.kind !== 'quotation'; })), before, 'أوامر البيع زي ما هي');
});

console.log('— ترقية عروض الأسعار: سطر الأوامر —');

test('--dry-run مابيكتبش ملف', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmq-'));
  var file = path.join(dir, 'book.json');
  var out = path.join(dir, 'new.json');
  fs.writeFileSync(file, JSON.stringify(legacyBook()), 'utf8');
  var code = MQ.main(['node', 'migrate-quotes.js', file, '--out', out, '--dry-run']);
  eq(code, 0, 'كود الخروج');
  eq(fs.existsSync(out), false, 'مفيش ملف جديد');
  eq(fs.existsSync(out + '.backup.json'), false, 'مفيش نسخة احتياطية');
});

test('التشغيل بيكتب الدفتر الجديد + نسخة احتياطية', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmq-'));
  var file = path.join(dir, 'book.json');
  var out = path.join(dir, 'new.json');
  fs.writeFileSync(file, JSON.stringify(legacyBook()), 'utf8');
  var code = MQ.main(['node', 'migrate-quotes.js', file, '--out', out]);
  eq(code, 0, 'كود الخروج');
  eq(fs.existsSync(out), true, 'الملف الجديد موجود');
  eq(fs.existsSync(out + '.backup.json'), true, 'النسخة الاحتياطية موجودة');
  var nb = JSON.parse(fs.readFileSync(out, 'utf8'));
  eq(nb.docs.filter(function (d) { return d.kind === 'quotation'; })[0].status, 'draft', 'الترقية اتكتبت');
});

test('ملف مش JSON بيطلع خطأ بكود 1', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmq-'));
  var file = path.join(dir, 'bad.json');
  fs.writeFileSync(file, '{مش JSON', 'utf8');
  eq(MQ.main(['node', 'migrate-quotes.js', file, '--dry-run']), 1, 'كود الخروج');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
