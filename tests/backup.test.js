/* GHONEIM METAL — اختبارات وحدة النسخ الاحتياطي والاسترجاع.
   تشغيل: node tests/backup.test.js
   من غير أي مكتبات برّه node نفسه. */
var GM = require('../logic.js');
var B = require('../backup.js');
var crypto = require('crypto');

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
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function has(text, part, what) {
  if (String(text).indexOf(part) < 0) throw new Error((what || 'النص مش فيه') + ' "' + part + '": ' + text);
}
/* نفس الدفتر بمفاتيح بترتيب مختلف — البصمة لازم تفضل زي ما هي */
function reorder(v) {
  if (v instanceof Array) return v.map(reorder);
  if (v && typeof v === 'object') {
    var out = {};
    Object.keys(v).reverse().forEach(function (k) { out[k] = reorder(v[k]); });
    return out;
  }
  return v;
}

var FIXED = '2026-12-07T20:00:00.000Z';

function demoBook() {
  var b = GM.emptyDB('2026-12-01');
  b.meta.company = 'GHONEIM METAL';
  b.items.push({ id: 'i1', code: 'UNI-01', name: 'حامل يونيفرسال جانبي', unit: 'قطعة', price: 150, buy: 100, cost: 0, types: [], units: [] });
  b.partners.push({ id: 'p1', kind: 'supplier', name: 'الرباح' });
  b.partners.push({ id: 'p2', kind: 'customer', name: 'شركية يونيفيرسل' });
  b.accounts.push({ id: 'a2', name: 'بنك مصر', kind: 'bank', opening: 0 });
  var po = ok(GM.createPO(b, { partnerId: 'p1', date: '2026-12-02', lines: [{ itemId: 'i1', qty: 10, price: 100 }] }), 'أمر شراء');
  ok(GM.receivePO(b, po.id, {}), 'استلام');
  var so = ok(GM.createSO(b, { partnerId: 'p2', date: '2026-12-03', lines: [{ itemId: 'i1', qty: 4, price: 150 }] }), 'أمر بيع');
  ok(GM.deliverSO(b, so.id, [{ soLineId: so.lines[0].id, qty: 4 }]), 'تسليم');
  ok(GM.invoiceSO(b, so.id, [{ soLineId: so.lines[0].id, qty: 4 }]), 'فاتورة');
  GM.addReceipt(b, { partnerId: 'p2', amount: 300, accountId: 'a1', date: '2026-12-04', advance: true });
  GM.addExpense(b, { amount: 100, accountId: 'a1', note: 'كهربا', date: '2026-12-04' });
  return b;
}
function exported(book) { return ok(B.exportBook(book, { createdAt: FIXED })); }
function envOf(ex) { return JSON.parse(ex.json); }
function inspect(x) { return ok(B.inspectBackup(x)).ok; }
/* بعد أي تعديل في البيانات: نصلّح المقاس والبصمة عشان نختبر الفحص اللي بعده */
function reseal(env) {
  env.size = B.byteLen(B.canonical(env.payload));
  env.hash = B.hashOf(env);
  return env;
}

console.log('— النسخ الاحتياطي —');

/* 1 */
test('تصدير دفتر فيه حركة: علامة وإصدار وتاريخ ومقاس وبصمة وعدد مستندات', function () {
  var b = demoBook();
  var ex = ok(B.exportBook(b, { createdAt: FIXED, label: 'نسخة اختبار' }), 'تصدير');
  eq(ex.ok.format, B.FORMAT, 'علامة النسخة');
  eq(ex.ok.formatVersion, 1, 'إصدار النسخة');
  eq(ex.ok.createdAt, FIXED, 'تاريخ النسخة');
  eq(ex.ok.hashAlgo, 'sha256', 'نوع البصمة');
  eq(ex.hash.length, 64, 'طول البصمة');
  eq(ex.ok.payload.docs.length, b.docs.length, 'كل المستندات جوه النسخة');
  eq(ex.counts.docs, b.docs.length, 'عدد المستندات');
  eq(ex.ok.payload.meta.company, 'GHONEIM METAL', 'اسم الشركة');
  eq(ex.ok.label, 'نسخة اختبار', 'وصف النسخة');
  if (!(ex.size > 0)) throw new Error('المقاس مش موجب');
  if (!(ex.fileBytes > ex.size)) throw new Error('حجم الملف لازم يكون أكبر من حجم البيانات');
  has(ex.json, '"payload"', 'الملف المنظم لازم يكون فيه payload');
  eq(ok(B.validateBackup(ex.json)).ok.hash, ex.hash, 'النسخة اللي طلعت بتعدّي التحقق');
});

/* 2 */
test('التصدير مابيغيّرش الدفتر الأصلي ولا بيسجّل حركة في التدقيق', function () {
  var b = demoBook();
  var before = snap(b), auditBefore = b.audit.length;
  exported(b);
  exported(b);
  eq(snap(b), before, 'الدفتر الأصلي اتغيّر بعد التصدير');
  eq(b.audit.length, auditBefore, 'التصدير كتب في سجل التدقيق');
});

/* 3 */
test('نفس البيانات = نفس البصمة، وأي تغيير في مبلغ = بصمة مختلفة', function () {
  var b = demoBook();
  var e1 = exported(b);
  var e2 = exported(clone(b));
  eq(e2.hash, e1.hash, 'نفس الدفتر طلع ببصمتين مختلفتين');
  var b2 = clone(b);
  var inv = b2.docs.filter(function (d) { return d.kind === 'invoice'; })[0];
  inv.lines[0].price = 999;
  var e3 = exported(b2);
  if (e3.hash === e1.hash) throw new Error('تغيير سعر في فاتورة ماغيّرش البصمة');
});

/* 4 */
test('البصمة مابتتأثرش بترتيب مفاتيح الكائن', function () {
  var b = demoBook();
  var e1 = exported(b);
  var e2 = exported(reorder(b));
  eq(e2.hash, e1.hash, 'ترتيب المفاتيح غيّر البصمة');
  eq(ok(B.validateBackup(e2.json)).ok.hash, e1.hash, 'النسخة المرتبة بطريقة تانية بتتحقق');
});

/* 5 */
test('المقاس محسوب بالبايت (العربي حرفين) مش بعدد الحروف', function () {
  var b = demoBook();
  var ex = exported(b);
  var canon = B.canonical(ex.ok.payload);
  eq(ex.size, B.byteLen(canon), 'المقاس المسجل');
  if (!(ex.size > canon.length)) throw new Error('المقاس لازم يبقى أكبر من عدد الحروف لأن فيه عربي');
});

/* 6 */
test('sha256 مطابق لحساب node على نص فاضي وعربي وطويل', function () {
  ['', 'abc', 'مرحبا بالعالم', 'GHONEIM METAL — نسخة 2026', new Array(400).join('x')].forEach(function (s) {
    var mine = B.sha256(s);
    var node = crypto.createHash('sha256').update(s, 'utf8').digest('hex');
    eq(mine, node, 'sha256 لـ "' + s.slice(0, 12) + '"');
  });
});

/* 7 */
test('تصدير دفتر فاضي بيشتغل وبيعدّي التحقق', function () {
  var b = GM.emptyDB('2026-12-01');
  var ex = exported(b);
  eq(ex.counts.docs, 0, 'عدد المستندات');
  var v = ok(B.validateBackup(ex.json), 'تحقق دفتر فاضي');
  eq(v.ok.counts.docs, 0, 'عدد المستندات في التحقق');
  var r = ok(B.restoreBook(null, ex.json), 'استرجاع على مفيش دفتر حالي');
  eq(r.ok.docs.length, 0, 'الدفتر المسترجع فاضي');
  eq(r.rollback, null, 'مفيش دفتر قديم يعني مفيش rollback');
});

/* 8 */
test('تصدير مدخل مش دفتر بيترفض برسالة واضحة', function () {
  err(B.exportBook(null), 'مفيش دفتر');
  err(B.exportBook({ docs: [], items: [] }), 'ناقص');
});

console.log('\n— تقرير «نسخة سليمة؟» —');

/* 9 */
test('ملف نسخة سليم: التقرير بيقول سليمة وبيرجّع الأرقام', function () {
  var b = demoBook();
  var ex = exported(b);
  var rep = inspect(ex.json);
  eq(rep.valid, true, 'النسخة سليمة');
  eq(rep.isBackup, true, 'الملف نسخة');
  eq(rep.problems.length, 0, 'مفيش مشاكل');
  eq(rep.counts.docs, b.docs.length, 'عدد المستندات');
  eq(rep.docCount, b.docs.length, 'عدد المستندات للتقرير');
  eq(rep.company, 'GHONEIM METAL', 'اسم الشركة');
  eq(rep.startDate, '2026-12-01', 'بداية النظام');
  eq(rep.hashShort.length, 12, 'البصمة المختصرة');
  if (!(rep.size > 0)) throw new Error('المقاس مش موجب');
});

/* 10 */
test('ملف مش JSON: تقرير برسالة عربي من غير ما يرمي غلط', function () {
  var rep = inspect('{"format": "GM_BACKUP", "payload": ');
  eq(rep.valid, false, 'الملف التالف لازم يبان غير سليم');
  has(rep.problems[0], 'JSON', 'رسالة الملف التالف');
});

/* 11 */
test('ملف JSON سليم بس مش نسخة من البرنامج', function () {
  var rep = inspect('{"hello": 1}');
  eq(rep.valid, false, 'مش نسخة يعني مش سليمة');
  eq(rep.isBackup, false, 'العلامة مش موجودة');
  has(rep.problems[0], 'مش نسخة', 'رسالة العلامة');
});

/* 12 */
test('نسخة اتلاعب في مبلغ جواها: البصمة بتمسكه', function () {
  var ex = exported(demoBook());
  var env = envOf(ex);
  var doc = env.payload.docs.filter(function (d) { return d.kind === 'invoice'; })[0];
  doc.lines[0].price = 5000;
  var rep = inspect(JSON.stringify(env));
  eq(rep.valid, false, 'النسخة المتلاعب فيها لازم تبان غير سليمة');
  has(rep.problems.join(' | '), 'البصمة', 'السبب لازم يكون البصمة');
});

/* 13 */
test('نسخة ناقصة قسم (الطرفين): التقرير بيقول الناقص', function () {
  var ex = exported(demoBook());
  var env = envOf(ex);
  delete env.payload.partners;
  var rep = inspect(JSON.stringify(env));
  eq(rep.valid, false, 'النسخة الناقصة لازم تبان غير سليمة');
  has(rep.problems.join(' | '), 'قسم الطرفين', 'اسم القسم الناقص');
});

/* 14 */
test('أي مدخل غريب (فاضي/رقم/null) مابيرميش غلط', function () {
  [null, undefined, 42, true, [], {}].forEach(function (x) {
    var rep = inspect(x);
    eq(rep.valid, false, 'مدخل ' + JSON.stringify(x) + ' لازم يبان غير سليم');
    if (!rep.problems.length) throw new Error('مفيش سبب مكتوب للمدخل ' + JSON.stringify(x));
  });
});

/* 15 */
test('ملف فاضي: رسالة إن الملف فاضي', function () {
  var rep = inspect('   ');
  eq(rep.valid, false, 'الملف الفاضي مش سليم');
  has(rep.problems[0], 'فاضي', 'رسالة الملف الفاضي');
});

console.log('\n— التحقق قبل الاسترجاع —');

/* 16 */
test('نسخة سليمة: التحقق بيرجّع الدفتر والأرقام والبصمة', function () {
  var b = demoBook();
  var ex = exported(b);
  var v = ok(B.validateBackup(ex.json), 'تحقق');
  eq(v.ok.hash, ex.hash, 'البصمة');
  eq(v.ok.createdAt, FIXED, 'التاريخ');
  eq(v.ok.formatVersion, 1, 'الإصدار');
  eq(v.ok.counts.docs, b.docs.length, 'عدد المستندات');
  eq(B.canonical(v.ok.payload), B.canonical(b), 'الدفتر المسترجع مطابق للأصل');
  near(v.ok.totals.sales, B.totalsOf(b).sales, 'إجمالي المبيعات');
});

/* 17 */
test('بصمة غلط: مرفوض برسالة البصمة', function () {
  var env = envOf(exported(demoBook()));
  env.hash = new Array(65).join('a');
  err(B.validateBackup(env), 'البصمة');
});

/* 18 */
test('إصدار مختلف: مرفوض وبيقول الإصدار', function () {
  var env = envOf(exported(demoBook()));
  env.formatVersion = 2;
  var e = err(B.validateBackup(env), 'إصدار');
  has(e.error, '2', 'رقم الإصدار في الرسالة');
});

/* 19 */
test('ملف مقطوع: مرفوض برسالة JSON', function () {
  var ex = exported(demoBook());
  err(B.validateBackup(ex.json.slice(0, ex.json.length - 40)), 'JSON');
});

/* 20 */
test('شكل ناقص: مرفوض برسالة القسم الناقص', function () {
  var env = envOf(exported(demoBook()));
  delete env.payload.partners;
  err(B.validateBackup(env), 'قسم الطرفين');
});

/* 21 */
test('عدد المستندات المسجل مش مطابق: مرفوض', function () {
  var env = envOf(exported(demoBook()));
  env.counts.docs = 99;
  var e = err(B.validateBackup(env), 'عدد المستندات');
  has(e.error, '99', 'العدد المسجل في الرسالة');
});

/* 22 */
test('مستندين بنفس المعرّف: مرفوض حتى لو البصمة متصلّحة', function () {
  var env = envOf(exported(demoBook()));
  env.payload.docs[1].id = env.payload.docs[0].id;
  reseal(env);
  err(B.validateBackup(env), 'بنفس المعرّف');
});

/* 23 */
test('عدد المستندات المتوقع مختلف: مرفوض', function () {
  var ex = exported(demoBook());
  err(B.validateBackup(ex.json, { expectDocs: 3 }), 'المتوقع');
});

console.log('\n— الاسترجاع —');

/* 24 */
test('دورة كاملة: تصدير ثم تعديل ثم استرجاع بيرجّع الدفتر زي لحظة النسخة', function () {
  var b = demoBook();
  var ex = exported(b);
  var docsBefore = b.docs.length, balBefore = GM.accountBalance(b, 'a1');

  var changed = clone(b);
  GM.addExpense(changed, { amount: 250, accountId: 'a1', note: 'مصروف بعد النسخة', date: '2026-12-06' });
  eq(changed.docs.length, docsBefore + 1, 'الدفتر اتغيّر قبل الاسترجاع');

  var r = ok(B.restoreBook(changed, ex.json), 'استرجاع');
  eq(r.ok.docs.length, docsBefore, 'عدد المستندات رجع');
  near(GM.accountBalance(r.ok, 'a1'), balBefore, 'رصيد الخزنة رجع');
  eq(GM.physical(r.ok, 'i1'), GM.physical(b, 'i1'), 'رصيد المخزون رجع');
  /* بعد ما نشيل سطر التدقيق اللي الاسترجاع كتبه، البصمة لازم ترجع زي الأصل بالظبط */
  var clean = clone(r.ok);
  clean.audit = clone(b.audit);
  eq(exported(clean).hash, ex.hash, 'الدفتر المسترجع مش مطابق للأصل');
});

/* 25 */
test('الاسترجاع مابيغيّرش الدفتر الحالي', function () {
  var b = demoBook();
  var ex = exported(b);
  var current = clone(b);
  GM.addExpense(current, { amount: 90, accountId: 'a1', note: 'بعد', date: '2026-12-06' });
  var before = snap(current);
  ok(B.restoreBook(current, ex.json));
  eq(snap(current), before, 'الدفتر الحالي اتغيّر بعد الاسترجاع');
});

/* 26 */
test('rollback: بيرجّع نسخة كاملة من الدفتر القديم ويرجع بيها', function () {
  var b = demoBook();
  var ex = exported(b);
  var current = clone(b);
  GM.addExpense(current, { amount: 90, accountId: 'a1', note: 'بعد النسخة', date: '2026-12-06' });

  var r = ok(B.restoreBook(current, ex.json), 'استرجاع');
  if (!r.rollback) throw new Error('مفيش rollback في نتيجة الاسترجاع');
  eq(B.canonical(r.rollback.book), B.canonical(current), 'نسخة الرجوع مش هي الدفتر القديم');
  eq(ok(B.validateBackup(r.rollback.json)).ok.hash, r.rollback.hash, 'ملف الرجوع نفسه بيتحقق');
  var back = ok(B.restoreBook(r.ok, r.rollback.json), 'رجوع بالـ rollback');
  eq(back.ok.docs.length, current.docs.length, 'عدد المستندات بعد الرجوع');
  var clean = clone(back.ok);
  clean.audit = clone(current.audit);          /* سطر التدقيق بتاع الرجوع نفسه */
  eq(B.canonical(clean), B.canonical(current), 'الرجوع مارجّعش الدفتر القديم زي ما كان');
});

/* 27 */
test('استرجاع ملف تالف: مرفوض والدفتر الحالي زي ما هو', function () {
  var b = demoBook();
  var ex = exported(b);
  var current = clone(b);
  GM.addExpense(current, { amount: 90, accountId: 'a1', note: 'بعد', date: '2026-12-06' });
  var before = snap(current);

  var env = envOf(ex);
  env.payload.docs[0].lines = 'خربان';
  err(B.restoreBook(current, JSON.stringify(env)), 'مرفوضة');
  err(B.restoreBook(current, 'مش JSON خالص'), 'مرفوضة');
  eq(snap(current), before, 'الدفتر الحالي اتغيّر بعد محاولة استرجاع مرفوضة');
});

/* 28 */
test('استرجاع نسخة بإصدار مختلف: مرفوض', function () {
  var env = envOf(exported(demoBook()));
  env.formatVersion = 7;
  err(B.restoreBook(demoBook(), env), 'إصدار');
});

/* 29 */
test('الاسترجاع بيسجّل حركة في سجل التدقيق بتاعة الدفتر الجديد بس', function () {
  var b = demoBook();
  var ex = exported(b);
  var auditBefore = b.audit.length;
  var r = ok(B.restoreBook(b, ex.json), 'استرجاع');
  eq(r.ok.audit[0].action, 'استرجاع نسخة', 'سطر التدقيق');
  has(r.ok.audit[0].detail, r.restored.hashShort, 'البصمة في سطر التدقيق');
  eq(b.audit.length, auditBefore, 'الدفتر الأصلي أخد سطر تدقيق من الاسترجاع');
});

console.log('\n— مقارنة نسختين —');

/* 30 */
test('نفس النسختين: مفيش أي فرق', function () {
  var ex = exported(demoBook());
  var cmp = ok(B.compareBackups(ex.json, ex.json), 'مقارنة');
  eq(cmp.ok.same, true, 'النسختين المفروض متطابقين');
  has(cmp.ok.text, 'مفيش أي فرق', 'نص المقارنة');
  cmp.ok.counts.forEach(function (r) { eq(r.delta, 0, 'فرق في ' + r.label); });
});

/* 31 */
test('نسخة مقابل دفتر اتغيّر: بيدّي فروق المستندات والإجماليات والأرصدة', function () {
  var b = demoBook();
  var ex = exported(b);
  var after = clone(b);
  GM.addExpense(after, { amount: 250, accountId: 'a1', note: 'كهربا زيادة', date: '2026-12-06' });
  GM.addReceipt(after, { partnerId: 'p2', amount: 400, accountId: 'a1', date: '2026-12-06', advance: true });

  var cmp = ok(B.compareBackups(ex.json, after), 'مقارنة');
  eq(cmp.ok.same, false, 'لازم يبان فيه فرق');
  var docs = cmp.ok.counts.filter(function (r) { return r.key === 'docs'; })[0];
  eq(docs.delta, 2, 'فرق عدد المستندات');
  var exp = cmp.ok.totals.filter(function (r) { return r.key === 'expenses'; })[0];
  near(exp.delta, 250, 'فرق المصروفات');
  var coll = cmp.ok.totals.filter(function (r) { return r.key === 'collections'; })[0];
  near(coll.delta, 400, 'فرق التحصيلات');
  var cash = cmp.ok.totals.filter(function (r) { return r.key === 'cash'; })[0];
  near(cash.delta, 150, 'فرق الخزينة (تحصيل 400 − مصروف 250)');
  var acc = cmp.ok.accounts.filter(function (r) { return r.id === 'a1'; })[0];
  near(acc.delta, 150, 'فرق رصيد الخزنة');
  has(cmp.ok.text, 'المستندات', 'نص المقارنة');
  eq(cmp.ok.b.label, 'الدفتر الحالي', 'الطرف التاني دفتر مش نسخة');
});

/* 32 */
test('مقارنة دفترين مباشرة (من غير ملف نسخة) شغالة', function () {
  var b = demoBook();
  var same = ok(B.compareBackups(b, clone(b)), 'مقارنة دفترين');
  eq(same.ok.same, true, 'الدفترين متطابقين');
  var changed = clone(b);
  GM.addExpense(changed, { amount: 10, accountId: 'a1', note: 'بسيط', date: '2026-12-06' });
  eq(ok(B.compareBackups(b, changed)).ok.same, false, 'لازم يبان الفرق');
});

/* 33 */
test('مقارنة ملف مش نسخة: مرفوضة', function () {
  var ex = exported(demoBook());
  err(B.compareBackups(ex.json, '{"a":1}'), 'مش نسخة');
  err(B.compareBackups(ex.json, 'مش JSON'), 'JSON');
});

console.log('\n— الملخص —');

/* 34 */
test('ملخص نسخة سليمة: الشركة والتاريخ والعدد والحالة', function () {
  var b = demoBook();
  var ex = exported(b);
  var s = ok(B.backupSummary(ex.json)).ok;
  eq(s.valid, true, 'النسخة سليمة');
  eq(s.isBackup, true, 'ملف نسخة');
  eq(s.company, 'GHONEIM METAL', 'الشركة');
  eq(s.docCount, b.docs.length, 'عدد المستندات');
  has(s.text, 'GHONEIM METAL', 'الشركة في النص');
  has(s.text, '2026-12-07 20:00', 'التاريخ في النص');
  has(s.text, 'المستندات', 'عدد المستندات في النص');
  has(s.text, 'سليمة', 'الحالة في النص');
  has(s.text, s.hashShort, 'البصمة في النص');

  var plain = ok(B.backupSummary(b)).ok;
  /* الدفتر الخام (v:1) بقى مقبول كـ«نسخة قديمة» بالشكل والعدد — عشان نسخ الكابتن القديمة تترجع */
  eq(plain.isBackup, true, 'الدفتر الخام بيتقبل كنسخة قديمة');
  eq(plain.legacy, true, 'متعلّم إنها نسخة قديمة');
  eq(plain.counts.docs, b.docs.length, 'عدد مستندات النسخة القديمة');
  has(plain.text, 'الدفتر سليم', 'حالة الدفتر المباشر');
});

/* 35 */
test('ملخص ملف تالف: بيقول المشكلة بدل ما يعدّيها', function () {
  var s = ok(B.backupSummary('مش JSON خالص')).ok;
  eq(s.valid, false, 'الملف التالف مش سليم');
  has(s.text, 'فيها مشاكل', 'الحالة في النص');
  has(s.problems[0], 'JSON', 'سبب المشكلة');
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
