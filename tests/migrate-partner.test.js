/* GHONEIM METAL — اختبارات سكربت نقل بيانات الشريك السريع من النموذج القديم.
   تشغيل: node tests/migrate-partner.test.js
   من غير أي مكتبات برّه node نفسه. */
var fs = require('fs');
var os = require('os');
var path = require('path');
var cp = require('child_process');
var FP = require('../fastpartner.js');
var MIG = require('../migrate-partner.js');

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

/* دفتر بالشكل القديم: partnerAccs فيها حسابين، واحد نشط وواحد اتقفل بسحب كل حاجة */
function oldBook() {
  var b = {
    v: 1, meta: { company: 'GHONEIM METAL', startDate: '2026-12-01', currency: 'EGP' },
    items: [], whs: [{ id: 'w1', name: 'المخزن الرئيسي' }], partners: [],
    accounts: [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }],
    docs: [], moves: [], audit: [], users: [], stages: [], assets: [], seq: {}, settings: {}
  };
  b.partnerAccs = [
    { id: 'pa1', name: 'عمرو السيد', phone: '01001234567', note: '', status: 'open',
      createdAt: '2026-12-01T00:00:00.000Z',
      deals: [{ id: 'pd1', no: 'PD-00001', date: '2026-12-03', capital: 10000, buyPer: 100, allInPer: 10,
        sellPer: 140, units: 90, purchase: 9000, allIn: 900, leftover: 100, revenue: 12600,
        profit: 2700, partnerShare: 1350, partnerLoss: 0 }],
      entries: [
        { id: 'pe1', date: '2026-12-01', type: 'capital-in', label: 'رأس مال داخل', amount: 10000, capitalDelta: 10000, profitDelta: 0, withdrawnDelta: 0 },
        { id: 'pe2', date: '2026-12-03', type: 'deal', label: 'ربح صفقة PD-00001', amount: 1350, capitalDelta: 0, profitDelta: 1350, withdrawnDelta: 0, dealId: 'pd1', dealNo: 'PD-00001' },
        { id: 'pe3', date: '2026-12-05', type: 'withdraw-profit', label: 'سحب الأرباح', amount: 1000, capitalDelta: 0, profitDelta: -1000, withdrawnDelta: 1000 }
      ] },
    { id: 'pa2', name: 'هدى', phone: '', note: 'شريكة قديمة', status: 'closed',
      createdAt: '2026-12-01T00:00:00.000Z',
      deals: [{ id: 'pd2', no: 'PD-00001', date: '2026-12-04', capital: 5000, buyPer: 100, allInPer: 10,
        sellPer: 120, units: 45, purchase: 4500, allIn: 450, leftover: 50, revenue: 5400,
        profit: 450, partnerShare: 225, partnerLoss: 0 }],
      entries: [
        { id: 'pe4', date: '2026-12-01', type: 'capital-in', label: 'رأس مال داخل', amount: 5000, capitalDelta: 5000, profitDelta: 0, withdrawnDelta: 0 },
        { id: 'pe5', date: '2026-12-04', type: 'deal', label: 'ربح صفقة PD-00001', amount: 225, capitalDelta: 0, profitDelta: 225, withdrawnDelta: 0, dealId: 'pd2', dealNo: 'PD-00001' },
        { id: 'pe6', date: '2026-12-06', type: 'withdraw-all', label: 'سحب كل حاجة', amount: 5225, capitalDelta: -5000, profitDelta: -225, withdrawnDelta: 5225 }
      ] }
  ];
  return b;
}

console.log('— نقل بيانات الشريك السريع —');

/* 1 */
test('بيقرا partnerAccs وينتج شركاء جدد بأرصدة مطابقة للقديم بالقرش', function () {
  var b = oldBook();
  var r = ok(MIG.migratePartner(b));
  eq(r.book.fastPartners.length, 2, 'عدد الشركاء');
  eq(r.report.partners.length, 2, 'تقرير الشركاء');
  r.report.partners.forEach(function (p) {
    eq(p.match, true, 'مطابقة رصيد ' + p.name);
    eq(p.newBalance, p.oldRemaining, 'رصيد ' + p.name);
  });
  var amr = r.report.partners.filter(function (p) { return p.name === 'عمرو السيد'; })[0];
  eq(amr.oldRemaining, 10350, 'رصيد عمرو القديم (10,000 + 1,350 − 1,000)');
  eq(amr.newBalance, 10350, 'رصيده الجديد');
  eq(amr.newCapital, 10000, 'رأس المال');
  eq(amr.newAvailableProfit, 350, 'الأرباح المتاحة');
  eq(r.report.totals.oldRemaining, 10350, 'إجمالي القديم');
  eq(r.report.totals.newBalance, 10350, 'إجمالي الجديد');
});

/* 2 */
test('الشركاء بيتنقلوا بحالتهم الصح والصفقات القديمة مقفولة', function () {
  var r = ok(MIG.migratePartner(oldBook()));
  var amr = r.book.fastPartners.filter(function (p) { return p.name === 'عمرو السيد'; })[0];
  var hoda = r.book.fastPartners.filter(function (p) { return p.name === 'هدى'; })[0];
  eq(amr.status, 'active', 'عمرو نشط');
  eq(hoda.status, 'closed', 'هدى مقفولة');
  eq(amr.imported, true, 'معلّم كمستورد');
  eq(amr.phone, '01001234567', 'التليفون');
  eq(r.book.fastDeals.length, 2, 'الصفقتين اتنقلوا');
  r.book.fastDeals.forEach(function (d) {
    eq(d.status, 'closed', 'الصفقة مقفولة');
    eq(d.shares.captain, 0, 'مفيش نصيب كابتن مخترع');
    eq(d.shares.company, 0, 'مفيش حصة شركة مخترعة');
    eq(d.imported, true, 'الصفقة معلّمة مستوردة');
  });
  var d1 = r.book.fastDeals.filter(function (d) { return d.id === amr.no + '/PD-00001'; })[0];
  eq(d1.net, 2700, 'ربح الصفقة زي ما هو');
  eq(d1.shares.partner, 1350, 'نصيب الشريك زي ما هو');
});

/* 3 */
test('الحركات بتتحول لأنواعها الصح وترتيبها وتأثيرها بيحافظ على الرصيد', function () {
  var r = ok(MIG.migratePartner(oldBook()));
  var amr = r.book.fastPartners.filter(function (p) { return p.name === 'عمرو السيد'; })[0];
  var hoda = r.book.fastPartners.filter(function (p) { return p.name === 'هدى'; })[0];
  var kindsA = r.book.fastMoves.filter(function (m) { return m.partnerId === amr.id; }).map(function (m) { return m.kind; });
  eq(kindsA.join(','), 'capital_in,deal_profit,withdraw_profit', 'حركات عمرو');
  var kindsH = r.book.fastMoves.filter(function (m) { return m.partnerId === hoda.id; }).map(function (m) { return m.kind; });
  eq(kindsH.join(','), 'capital_in,deal_profit,capital_return,profit_payout', 'حركات هدى (سحب كل حاجة)');
  r.book.fastMoves.forEach(function (m) {
    eq(FP.r2(m.balanceBefore + m.delta), m.balanceAfter, 'حساب الحركة ' + m.kind);
    if (m.balanceAfter < 0) throw new Error('رصيد سالب بعد ' + m.kind);
  });
  var lastA = r.book.fastMoves.filter(function (m) { return m.partnerId === amr.id; });
  eq(lastA[lastA.length - 1].balanceAfter, 10350, 'آخر رصيد لعمرو');
  var st = ok(FP.partnerStatement(r.book, amr.id)).ok;
  eq(st.summary.balance, 10350, 'الكشف الجديد');
  eq(st.summary.profitWithdrawn, 1000, 'المسحوب');
  eq(st.summary.profitEarned, 1350, 'إجمالي الأرباح');
});

/* 4 */
test('الدفتر القديم مابيتغيّرش (النقل على نسخة)', function () {
  var b = oldBook();
  var before = snap(b);
  ok(MIG.migratePartner(b));
  eq(snap(b), before, 'الدفتر الأصلي اتغيّر');
  eq((b.fastPartners || []).length, 0, 'مفيش شركاء جداد اتكتبوا في الأصل');
});

/* 5 */
test('مفيش partnerAccs → تقرير «مفيش داتا» ومفيش دفتر جديد', function () {
  var b = FP.emptyBook('2026-12-01');
  var r = MIG.migratePartner(b);
  eq(r.noData, true, 'اتعلم كـ«مفيش داتا»');
  if (r.book) throw new Error('طلع دفتر مع إن مفيش داتا');
  if (r.message.indexOf('مفيش داتا') < 0) throw new Error('الرسالة مش واضحة: ' + r.message);
  var empty = { meta: {}, docs: [], partnerAccs: [] };
  eq(MIG.migratePartner(empty).noData, true, 'مصفوفة فاضية = مفيش داتا');
});

/* 6 */
test('النقل مابيتعملش مرتين على نفس الدفتر', function () {
  var r = ok(MIG.migratePartner(oldBook()));
  err(MIG.migratePartner(r.book), 'مابيتعملش مرتين');
  ok(MIG.migratePartner(r.book, { force: true }), 'بـforce بينفع');
});

/* 7 */
test('الدفتر الجديد بيشتغل عادي بالوحدة الجديدة بعد النقل', function () {
  var r = ok(MIG.migratePartner(oldBook()));
  var b = r.book;
  var amr = b.fastPartners.filter(function (p) { return p.name === 'عمرو السيد'; })[0];
  var bal = FP.partnerBalances(b, amr.id);
  eq(bal.free, 10000, 'رأس المال كله حر (الصفقات القديمة مقفولة)');
  var w = ok(FP.withdrawProfit(b, amr.id, { amount: 350, date: '2026-12-10' }));
  eq(FP.partnerBalances(w.book, amr.id).availableProfit, 0, 'سحب الأرباح القديمة');
  err(FP.withdrawProfit(w.book, amr.id, { amount: 1, date: '2026-12-11' }), 'الأرباح المتاحة');
  var d = ok(FP.allocateToDeal(w.book, amr.id, { dealId: 'D-NEW', capital: 10000, date: '2026-12-12' }));
  var closed = ok(FP.closeDeal(d.book, 'D-NEW', { revenue: 18000, cogs: 12000, expenses: 1000, date: '2026-12-15' }));
  eq(closed.ok.shares.partner, 2500, 'صفقة جديدة بعد النقل بتقسم 50/25/25');
  eq(closed.ok.shares.captain, 1250, 'نصيب الكابتن');
  eq(closed.ok.shares.company, 1250, 'حصة الشركة');
  var st = ok(FP.partnerStatement(closed.book, amr.id)).ok;
  eq(st.moves.filter(function (m) { return m.imported; }).length, 3, 'الحركات المستوردة معلّمة');
  ok(FP.statementSheet(closed.book, amr.id), 'التصدير بيشتغل على دفتر متنقل');
});

/* 8 */
test('الحركة اللي تأثيرها صفر أو سالب مابتضيعش في النقل (عكس حركة قديم)', function () {
  var b = oldBook();
  b.partnerAccs[0].entries.push({ id: 'pe7', date: '2026-12-07', type: 'reversal', label: 'عكس: ربح صفقة PD-00001', amount: -1350, capitalDelta: 0, profitDelta: -1350, withdrawnDelta: 0 });
  var r = ok(MIG.migratePartner(b));
  var amr = r.book.fastPartners.filter(function (p) { return p.name === 'عمرو السيد'; })[0];
  var moves = r.book.fastMoves.filter(function (m) { return m.partnerId === amr.id; });
  eq(moves.length, 4, 'العكس اتنقل كحركة');
  eq(moves[3].kind, 'reversal', 'نوعها عكس');
  eq(moves[3].delta, -1350, 'تأثيرها محفوظ');
  eq(FP.partnerBalances(r.book, amr.id).balance, 9000, 'الرصيد بعد العكس = 10,000 − 1,000');
  eq(FP.partnerBalances(r.book, amr.id).profitEarned, 0, 'الأرباح اتصفّرت بالعكس');
  eq(r.report.partners[0].match, true, 'التحقق عدّى');
});

/* 9 */
test('سكربت الأوامر: بيكتب ملف جديد ونسخة احتياطية، ومابيلمسش الأصلي', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-mig-'));
  var inFile = path.join(dir, 'book.json');
  var outFile = path.join(dir, 'book-new.json');
  var raw = JSON.stringify({ doc: oldBook(), rev: 7 }, null, 2);
  fs.writeFileSync(inFile, raw, 'utf8');

  var outTxt = cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'migrate-partner.js'), inFile, '--out', outFile], { encoding: 'utf8' });
  if (outTxt.indexOf('الرصيد: قديم 10350 / جديد 10350') < 0) throw new Error('تقرير النقل مش زي المتوقع:\n' + outTxt);
  eq(fs.readFileSync(inFile, 'utf8'), raw, 'الملف الأصلي اتغيّر');
  var written = JSON.parse(fs.readFileSync(outFile, 'utf8'));
  eq(written.rev, 7, 'الغلاف (rev) محفوظ');
  eq(written.doc.fastPartners.length, 2, 'الشركاء في الملف الجديد');
  eq(written.doc.partnerAccs.length, 2, 'القديم فاضل زي ما هو');
  eq(fs.readFileSync(outFile + '.backup.json', 'utf8'), raw, 'النسخة الاحتياطية');
  fs.rmSync(dir, { recursive: true, force: true });
});

/* 10 */
test('سكربت الأوامر: --dry-run مابيكتبش حاجة، و«مفيش داتا» بيطلع تقرير ومفيش ملف', function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-mig-'));
  var inFile = path.join(dir, 'book.json');
  var outFile = path.join(dir, 'book-new.json');
  fs.writeFileSync(inFile, JSON.stringify(oldBook()), 'utf8');
  var dry = cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'migrate-partner.js'), inFile, '--out', outFile, '--dry-run'], { encoding: 'utf8' });
  if (dry.indexOf('dry-run') < 0) throw new Error('مفيش تنبيه dry-run:\n' + dry);
  eq(fs.existsSync(outFile), false, 'الملف اتكتب في dry-run');

  var emptyFile = path.join(dir, 'empty.json');
  var emptyOut = path.join(dir, 'empty-new.json');
  fs.writeFileSync(emptyFile, JSON.stringify({ partnerAccs: [] }), 'utf8');
  var emptyTxt = cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'migrate-partner.js'), emptyFile, '--out', emptyOut], { encoding: 'utf8' });
  if (emptyTxt.indexOf('مفيش داتا') < 0) throw new Error('تقرير «مفيش داتا» مش زي المتوقع:\n' + emptyTxt);
  eq(fs.existsSync(emptyOut), false, 'كتب ملف مع إن مفيش داتا');
  fs.rmSync(dir, { recursive: true, force: true });
});

console.log('\n' + pass + ' نجح، ' + fail + ' فشل، الإجمالي ' + (pass + fail));
if (fail) {
  failures.forEach(function (f) { console.log('  - ' + f.name + ': ' + f.msg); });
  process.exit(1);
}
