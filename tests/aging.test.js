/* اختبارات وحدة التقارير التحليلية (aging.js) — من غير أي مكتبة خارجية.
   التشغيل: node tests/aging.test.js
   السيناريوهات كلها من شغل المصنع الحقيقي: عميل شركية يونيفيرسل، موردين الرباح ويحيى الأهرام،
   صنف حامل اوني زهر يونيفرسال، خزنة وبنك. التواريخ ثابتة عشان النتيجة تبقى قابلة للتكرار. */
var GM = require('../logic.js');
var A = require('../aging.js');

var passed = 0, failed = 0, lines = [];
function test(name, fn) {
  try { fn(); passed++; lines.push('✓ ' + name); }
  catch (e) { failed++; lines.push('✗ ' + name + '\n     ' + (e && e.message)); }
}
function eq(actual, expected, label) {
  if (actual !== expected) throw new Error((label || 'قيمة') + ': متوقع ' + JSON.stringify(expected) + ' وطلع ' + JSON.stringify(actual));
}
function near(actual, expected, label) {
  if (Math.abs(Number(actual) - Number(expected)) > 0.005) throw new Error((label || 'رقم') + ': متوقع ' + expected + ' وطلع ' + actual);
}
function ok(cond, label) { if (!cond) throw new Error(label || 'الشرط مش متحقق'); }

/* ---------- أدوات بناء البيانات ---------- */
function newDb() {
  var d = GM.emptyDB('2026-12-01');
  d.accounts.push({ id: 'a2', name: 'بنك مصر', kind: 'bank', opening: 0 });
  d.partners.push({ id: 'c1', kind: 'customer', name: 'شركية يونيفيرسل', phone: '' });
  d.partners.push({ id: 'c2', kind: 'customer', name: 'محل الحديد — العاشر', phone: '' });
  d.partners.push({ id: 's1', kind: 'supplier', name: 'الرباح', phone: '' });
  d.partners.push({ id: 's2', kind: 'supplier', name: 'يحيى الأهرام', phone: '' });
  d.items.push({ id: 'i1', name: 'حامل اوني زهر يونيفرسال — جانبي', unit: 'قطعة',
    units: [{ name: 'طقم', per: 3 }], cost: 0, min: 0 });
  return d;
}
function doc(db, o) { db.docs.push(o); return o; }
function inv(db, no, date, partnerId, amount) {
  return doc(db, { id: 'd-' + no, kind: 'invoice', no: no, date: date, partnerId: partnerId,
    status: 'posted', lines: [{ id: 'l-' + no, itemId: 'i1', qty: 1, price: amount }] });
}
function rcp(db, no, date, partnerId, amount, ref) {
  return doc(db, { id: 'd-' + no, kind: 'receipt', no: no, date: date, partnerId: partnerId,
    status: 'posted', ref: ref || '', lines: [{ id: 'l-' + no, qty: 1, price: amount }],
    pay: [{ accountId: 'a1', amount: amount }] });
}
function grn(db, no, date, partnerId, amount) {
  return doc(db, { id: 'd-' + no, kind: 'grn', no: no, date: date, partnerId: partnerId,
    status: 'posted', lines: [{ id: 'l-' + no, itemId: 'i1', qty: 1, price: amount }] });
}
function pay(db, no, date, partnerId, amount, ref) {
  return doc(db, { id: 'd-' + no, kind: 'payment', no: no, date: date, partnerId: partnerId,
    status: 'posted', ref: ref || '', lines: [{ id: 'l-' + no, qty: 1, price: amount }],
    pay: [{ accountId: 'a1', amount: -amount }] });
}
function ret(db, no, date, partnerId, dir, amount) {
  return doc(db, { id: 'd-' + no, kind: 'ret', no: no, date: date, partnerId: partnerId,
    dir: dir, status: 'posted', lines: [{ id: 'l-' + no, itemId: 'i1', qty: 1, price: amount }] });
}

/* ============ 1) أعمار الديون ============ */

test('فاتورة عمرها 30 يوم بالظبط بتقع في 0-30', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 10000);
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  eq(r.total, 10000, 'إجمالي مستحق');
  eq(r.b0_30, 10000, '0-30');
  eq(r.current, 0, 'لسه مااستحقش');
  eq(r.overdue, 10000, 'متأخر');
  eq(r.maxDaysLate, 30, 'أقدم تأخير');
  eq(r.termsDays, 0, 'مدة السداد');
  eq(r.items.length, 1, 'عدد البنود');
});

test('مدة سداد 45 يوم بتخلي الفاتورة لسه مااستحقتش', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 10000);
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31', termsDays: 45 });
  eq(r.items[0].dueDate, '2027-01-15', 'تاريخ الاستحقاق');
  eq(r.current, 10000, 'لسه مااستحقش');
  eq(r.b0_30, 0, '0-30');
  eq(r.overdue, 0, 'متأخر');

  db.partners[0].termsDays = 60;                       /* مدة الطرف نفسها بتغلب */
  var r2 = A.agingFor(db, 'c1', { asOf: '2026-12-31', termsDays: 0 });
  eq(r2.termsDays, 60, 'مدة الطرف');
  eq(r2.items[0].dueDate, '2027-01-30', 'الاستحقاق بمدة الطرف');
  eq(r2.current, 10000, 'لسه مااستحقش');
});

test('حدود الأقسام 30/31/60/61/90/91 يوم', function () {
  var db = newDb();
  inv(db, 'A', '2026-12-31', 'c1', 100);   /* 0 */
  inv(db, 'B', '2026-12-01', 'c1', 200);   /* 30 */
  inv(db, 'C', '2026-11-30', 'c1', 400);   /* 31 */
  inv(db, 'D', '2026-11-01', 'c1', 800);   /* 60 */
  inv(db, 'E', '2026-10-31', 'c1', 1600);  /* 61 */
  inv(db, 'F', '2026-10-02', 'c1', 3200);  /* 90 */
  inv(db, 'G', '2026-10-01', 'c1', 6400);  /* 91 */
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  eq(r.b0_30, 300, '0-30');
  eq(r.b31_60, 1200, '31-60');
  eq(r.b61_90, 4800, '61-90');
  eq(r.b90plus, 6400, 'أكتر من 90');
  eq(r.total, 12700, 'الإجمالي');
  eq(r.maxDaysLate, 91, 'أقدم تأخير');
  eq(r.oldestDueDate, '2026-10-01', 'أقدم استحقاق');
});

test('التحصيل بيتحسب FIFO على الأقدم الأول', function () {
  var db = newDb();
  inv(db, 'INV-A', '2026-12-01', 'c1', 5000);
  inv(db, 'INV-B', '2026-12-10', 'c1', 7000);
  rcp(db, 'RC-1', '2026-12-20', 'c1', 6000);
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  eq(r.total, 6000, 'الإجمالي');
  eq(r.items.length, 1, 'بنود مفتوحة');
  eq(r.items[0].no, 'INV-B', 'اللي فاضل');
  eq(r.items[0].remaining, 6000, 'المتبقي');
  eq(r.items[0].paid, 1000, 'المسدد');
  eq(r.b0_30, 6000, '0-30');
});

test('تحصيل مكتوب عليه رقم الفاتورة بيتحسب عليها قبل FIFO', function () {
  var db = newDb();
  inv(db, 'INV-A', '2026-12-01', 'c1', 5000);
  inv(db, 'INV-B', '2026-12-10', 'c1', 7000);
  rcp(db, 'RC-1', '2026-12-20', 'c1', 7000, 'INV-B');
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  eq(r.total, 5000, 'الإجمالي');
  eq(r.items.length, 1, 'بنود مفتوحة');
  eq(r.items[0].no, 'INV-A', 'اللي فاضل');
  eq(r.items[0].daysLate, 30, 'تأخير الأقدم');
});

test('الدفعة الزيادة بتفضل مقدمة ومابتدخلش في الأعمار', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 5000);
  rcp(db, 'RC-1', '2026-12-20', 'c1', 8000);
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  eq(r.total, 0, 'الإجمالي');
  eq(r.advance, 3000, 'دفعة مقدمة');
  eq(r.items.length, 0, 'بنود مفتوحة');
  eq(GM.partnerBalance(db, 'c1'), -3000, 'رصيد الطرف في البرنامج');
});

test('المستند المعكوس مابيدخلش في الأعمار', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 5000).reversed = true;
  inv(db, 'INV-00002', '2026-12-02', 'c1', 4000).reversed = true;
  inv(db, 'INV-00003', '2026-12-03', 'c1', 2000);
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  eq(r.total, 2000, 'الإجمالي');
  eq(r.items.length, 1, 'بنود مفتوحة');
  eq(GM.partnerBalance(db, 'c1'), 2000, 'رصيد الطرف في البرنامج');
});

test('إجمالي الأعمار بيساوي رصيد الطرف في logic.js (مع مرتجع)', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 10000);
  inv(db, 'INV-00002', '2026-12-10', 'c1', 3000);
  ret(db, 'RET-1', '2026-12-15', 'c1', 'in', 2000);   /* مرتجع عميل */
  rcp(db, 'RC-1', '2026-12-20', 'c1', 4000);
  var r = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  eq(r.total, 7000, 'الإجمالي');
  eq(GM.partnerBalance(db, 'c1'), 7000, 'رصيد الطرف في البرنامج');
  eq(r.items[0].remaining, 4000, 'متبقي الفاتورة الأولى');
  eq(r.items[1].remaining, 3000, 'متبقي الفاتورة الثانية');
});

test('ناحية الموردين: استلام ناقص دفعات', function () {
  var db = newDb();
  grn(db, 'GRN-00001', '2026-12-05', 's1', 20000);
  pay(db, 'PY-1', '2026-12-20', 's1', 8000);
  var r = A.agingFor(db, 's1', { asOf: '2026-12-31' });
  eq(r.side, 'supplier', 'الناحية');
  eq(r.total, 12000, 'إجمالي مستحق للمورد');
  eq(r.b0_30, 12000, '0-30');
  eq(r.maxDaysLate, 26, 'أقدم تأخير');
  eq(GM.partnerBalance(db, 's1'), -12000, 'رصيد المورد في البرنامج');
});

test('مرتجع لمورد بينقص أقدم استلام (FIFO)', function () {
  var db = newDb();
  grn(db, 'GRN-00001', '2026-12-01', 's1', 20000);
  grn(db, 'GRN-00002', '2026-12-15', 's1', 10000);
  ret(db, 'RET-1', '2026-12-20', 's1', 'out', 5000);
  var r = A.agingFor(db, 's1', { asOf: '2026-12-31' });
  eq(r.total, 25000, 'الإجمالي');
  eq(r.items[0].no, 'GRN-00001', 'أقدم استلام');
  eq(r.items[0].remaining, 15000, 'متبقي أقدم استلام');
  eq(r.items[1].remaining, 10000, 'متبقي الاستلام التاني');
});

test('التقرير بيفصل العملاء عن الموردين ويرتب بالأكبر', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 5000);
  inv(db, 'INV-00002', '2026-12-02', 'c2', 3000);
  grn(db, 'GRN-00001', '2026-12-03', 's1', 20000);
  var rep = A.agingReport(db, { asOf: '2026-12-31' });
  eq(rep.customers.length, 2, 'عدد العملاء');
  eq(rep.suppliers.length, 1, 'عدد الموردين');
  eq(rep.totals.customers.total, 8000, 'إجمالي العملاء');
  eq(rep.totals.suppliers.total, 20000, 'إجمالي الموردين');
  eq(rep.customers[0].id, 'c1', 'الأكبر الأول');
  eq(rep.totals.customers.count, 2, 'عدّاد العملاء');
});

test('تحصيل عميل مابيسددش مديونية عميل تاني', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 5000);
  rcp(db, 'RC-1', '2026-12-10', 'c2', 5000);
  var r1 = A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  var r2 = A.agingFor(db, 'c2', { asOf: '2026-12-31' });
  eq(r1.total, 5000, 'مديونية العميل الأول');
  eq(r2.total, 0, 'مديونية العميل التاني');
  eq(r2.advance, 5000, 'دفعة مقدمة للعميل التاني');
});

/* ============ 2) حد الائتمان ============ */

test('حد الائتمان: طلب داخل الحد مسموح', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 12000);
  var c = A.creditCheck(db, 'c1', 5000, 20000, { asOf: '2026-12-31' });
  eq(c.allowed, true, 'مسموح');
  eq(c.limit, 20000, 'الحد');
  eq(c.used, 12000, 'المستخدم');
  eq(c.available, 8000, 'المتبقي');
  eq(c.after, 17000, 'بعد البيع');
  eq(c.exceeded, false, 'تجاوز');
});

test('حد الائتمان: طلب أكبر من المتبقي مرفوض وبقول الزيادة', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 12000);
  var c = A.creditCheck(db, 'c1', 9000, 20000, { asOf: '2026-12-31' });
  eq(c.allowed, false, 'مرفوض');
  eq(c.exceeded, true, 'تجاوز');
  eq(c.overBy, 1000, 'قيمة الزيادة');
  ok(c.reason.length > 0, 'فيه سبب مكتوب');
});

test('حد الائتمان: طلب يساوي المتبقي بالظبط مسموح', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 12000);
  var c = A.creditCheck(db, 'c1', 8000, 20000, { asOf: '2026-12-31' });
  eq(c.allowed, true, 'مسموح');
  eq(c.after, 20000, 'بعد البيع');
  eq(c.available, 8000, 'المتبقي');
});

test('حد الائتمان: متأخرات أقدم من المدة المحددة بتوقف البيع', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-11-20', 'c1', 5000);          /* 41 يوم */
  var blocked = A.creditCheck(db, 'c1', 1000, 50000, { asOf: '2026-12-31', overdueBlockDays: 30 });
  eq(blocked.allowed, false, 'البيع موقوف');
  eq(blocked.blockedByOverdue, true, 'السبب تأخير');
  eq(blocked.maxDaysLate, 41, 'أقدم تأخير');
  eq(blocked.overdue, 5000, 'المتأخر');
  var loose = A.creditCheck(db, 'c1', 1000, 50000, { asOf: '2026-12-31', overdueBlockDays: 60 });
  eq(loose.allowed, true, 'مسموح لو المهلة 60 يوم');
});

test('حد الائتمان: العميل اللي دافع زيادة مستخدمه صفر', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 5000);
  rcp(db, 'RC-1', '2026-12-10', 'c1', 8000);
  var c = A.creditCheck(db, 'c1', 10000, 10000, { asOf: '2026-12-31' });
  eq(c.used, 0, 'المستخدم');
  eq(c.advance, 3000, 'الدفعة المقدمة');
  eq(c.available, 10000, 'المتبقي');
  eq(c.allowed, true, 'مسموح');
});

/* ============ 3) الكاش المتاح ============ */

test('الكاش المتاح = الخزن والبنوك ناقص الشيكات والمستحق للموردين', function () {
  var db = newDb();
  db.accounts[0].opening = 20000;      /* الخزنة */
  db.accounts[1].opening = 50000;      /* بنك مصر */
  rcp(db, 'RC-1', '2026-12-10', 'c1', 5000);          /* دخل الخزنة */
  grn(db, 'GRN-00001', '2026-12-05', 's1', 20000);    /* مستحق للمورد */
  var ch = [
    { no: 'CH-1', dueDate: '2027-01-10', amount: 12000 },   /* خلال 30 يوم */
    { no: 'CH-2', dueDate: '2027-02-15', amount: 30000 }    /* بعيد */
  ];
  var r = A.availableCash(db, { asOf: '2026-12-31', cheques: ch });
  eq(r.cash, 25000, 'الخزنة');
  eq(r.bank, 50000, 'البنك');
  eq(r.total, 75000, 'إجمالي الأرصدة');
  eq(r.cheques.count, 1, 'عدد الشيكات المستحقة');
  eq(r.cheques.total, 12000, 'قيمة الشيكات');
  eq(r.suppliers.due, 20000, 'مستحق للموردين');
  eq(r.commitments, 32000, 'الالتزامات');
  eq(r.available, 43000, 'الكاش المتاح');
});

test('الشيك المدفوع مابيتحسبش التزام', function () {
  var db = newDb();
  db.accounts[1].opening = 50000;
  var ch = [
    { no: 'CH-1', dueDate: '2027-01-05', amount: 5000, status: 'paid' },
    { no: 'CH-2', dueDate: '2027-01-06', amount: 7000, status: 'issued' }
  ];
  var r = A.availableCash(db, { asOf: '2026-12-31', cheques: ch });
  eq(r.cheques.count, 1, 'عدد الشيكات');
  eq(r.cheques.total, 7000, 'قيمة الشيكات');
  eq(r.available, 43000, 'الكاش المتاح');
});

test('شكل الشيك من وحدة الشيكات: الصادر بس هو الالتزام، والمستلم بيتعرض لوحده', function () {
  var db = newDb();
  db.accounts[1].opening = 50000;
  var ch = [
    { dueDate: '2027-01-10', direction: 'out', amount: 12000, status: 'open' },
    { dueDate: '2027-01-12', direction: 'in', amount: 9000, status: 'open' },
    { dueDate: '2027-01-15', direction: 'out', amount: 4000, status: 'cancelled' }
  ];
  var r = A.availableCash(db, { asOf: '2026-12-31', cheques: ch });
  eq(r.cheques.count, 1, 'عدد الشيكات الصادرة المستحقة');
  eq(r.cheques.total, 12000, 'قيمة الشيكات الصادرة');
  eq(r.cheques.received.count, 1, 'عدد الشيكات المستلمة');
  eq(r.cheques.received.total, 9000, 'قيمة الشيكات المستلمة');
  eq(r.commitments, 12000, 'الالتزامات');
  eq(r.available, 38000, 'الكاش المتاح');
});

test('شيك من غير direction بيتعامل على إنه صادر', function () {
  var db = newDb();
  db.accounts[1].opening = 50000;
  var r = A.availableCash(db, { asOf: '2026-12-31', cheques: [{ dueDate: '2027-01-10', amount: 12000 }] });
  eq(r.cheques.count, 1, 'عدد الشيكات');
  eq(r.cheques.total, 12000, 'قيمة الشيكات');
  eq(r.available, 38000, 'الكاش المتاح');
});

test('مورد بمدة سداد 60 يوم مابيتحسبش التزام خلال 30 يوم', function () {
  var db = newDb();
  db.accounts[1].opening = 50000;
  grn(db, 'GRN-00001', '2026-12-05', 's1', 20000);
  var ch = [{ no: 'CH-1', dueDate: '2027-01-10', amount: 12000 }];
  var r = A.availableCash(db, { asOf: '2026-12-31', cheques: ch, termsDays: 60 });
  eq(r.suppliers.due, 0, 'مستحق خلال المدة');
  eq(r.suppliers.all, 20000, 'إجمالي المستحق للمورد');
  eq(r.available, 38000, 'الكاش المتاح');
});

test('من غير شيكات ولا موردين الكاش المتاح = الأرصدة', function () {
  var db = newDb();
  db.accounts[0].opening = 15000;
  var r = A.availableCash(db, { asOf: '2026-12-31' });
  eq(r.total, 15000, 'الأرصدة');
  eq(r.commitments, 0, 'الالتزامات');
  eq(r.available, 15000, 'المتاح');
  eq(r.accounts.length, 2, 'الحسابات');
});

/* ============ 4) الهامش المتوقع ============ */

test('الهامش المتوقع بيكلّف الكمية FIFO من لوطات المخزن', function () {
  var db = newDb();
  GM.addMove(db, { itemId: 'i1', whId: 'w1', qty: 100, cost: 100, date: '2026-12-01', kind: 'in' });
  GM.addMove(db, { itemId: 'i1', whId: 'w1', qty: 100, cost: 120, date: '2026-12-05', kind: 'in' });
  var m = A.marginPreview(db, 'i1', 150, 250);
  eq(m.cost, 16000, 'التكلفة');
  eq(m.revenue, 37500, 'الإيراد');
  eq(m.margin, 21500, 'الهامش');
  eq(m.marginPct, 57.33, 'نسبة الهامش');
  eq(m.unitCost, 106.67, 'تكلفة الوحدة');
  eq(m.insufficient, false, 'الرصيد كافي');
  eq(m.stockQty, 200, 'الرصيد');
});

test('الهامش المتوقع بيعلّم لو الرصيد مش كافي', function () {
  var db = newDb();
  GM.addMove(db, { itemId: 'i1', whId: 'w1', qty: 100, cost: 100, date: '2026-12-01', kind: 'in' });
  GM.addMove(db, { itemId: 'i1', whId: 'w1', qty: 100, cost: 120, date: '2026-12-05', kind: 'in' });
  var m = A.marginPreview(db, 'i1', 250, 250);
  eq(m.cost, 28000, 'التكلفة');
  eq(m.shortQty, 50, 'الناقص');
  eq(m.insufficient, true, 'الرصيد مش كافي');
  eq(m.revenue, 62500, 'الإيراد');
  eq(m.margin, 34500, 'الهامش');
});

test('الهامش المتوقع بيحسب معامل الوحدة (الطقم = 3 قطع)', function () {
  var db = newDb();
  GM.addMove(db, { itemId: 'i1', whId: 'w1', qty: 100, cost: 100, date: '2026-12-01', kind: 'in' });
  var m = A.marginPreview(db, 'i1', 10, 250, { unitName: 'طقم' });
  eq(m.factor, 3, 'المعامل');
  eq(m.baseQty, 30, 'الكمية الأساسية');
  eq(m.revenue, 2500, 'الإيراد');
  eq(m.cost, 3000, 'التكلفة');
  eq(m.margin, -500, 'الهامش');
  eq(m.marginPct, -20, 'نسبة الهامش');
  eq(m.costPerSaleUnit, 300, 'تكلفة الطقم');
});

test('الدوال نقية: db مابيتغيرش خالص', function () {
  var db = newDb();
  inv(db, 'INV-00001', '2026-12-01', 'c1', 12000);
  grn(db, 'GRN-00001', '2026-12-03', 's1', 20000);
  rcp(db, 'RC-1', '2026-12-10', 'c1', 4000);
  GM.addMove(db, { itemId: 'i1', whId: 'w1', qty: 100, cost: 100, date: '2026-12-01', kind: 'in' });
  var before = JSON.stringify(db);
  A.agingReport(db, { asOf: '2026-12-31' });
  A.agingFor(db, 'c1', { asOf: '2026-12-31' });
  A.creditCheck(db, 'c1', 5000, 20000, { asOf: '2026-12-31' });
  A.availableCash(db, { asOf: '2026-12-31', cheques: [{ no: 'CH-1', dueDate: '2027-01-05', amount: 3000 }] });
  A.marginPreview(db, 'i1', 40, 250);
  eq(JSON.stringify(db), before, 'البيانات بعد النداءات');
});

test('دورة كاملة بمستندات البرنامج: الأعمار بتساوي لوحة الأرصدة', function () {
  var db = newDb();
  var po = GM.createPO(db, { partnerId: 's1', lines: [{ itemId: 'i1', qty: 200, price: 100 }], payMode: 'credit' });
  GM.receivePO(db, po.id);
  var so = GM.createSO(db, { partnerId: 'c1', lines: [{ itemId: 'i1', qty: 50, price: 300 }], payMode: 'credit' });
  GM.deliverSO(db, so.id);
  GM.invoiceSO(db, so.id);
  var k = GM.kpis(db), rep = A.agingReport(db, {});
  eq(rep.totals.customers.total, k.custDue, 'مستحق العملاء = اللوحة');
  eq(rep.totals.suppliers.total, k.suppDue, 'مستحق الموردين = اللوحة');
  eq(rep.totals.customers.total, GM.partnerBalance(db, 'c1'), 'رصيد العميل');
  eq(rep.totals.suppliers.total, -GM.partnerBalance(db, 's1'), 'رصيد المورد');

  GM.addReceipt(db, { partnerId: 'c1', amount: 5000, accountId: 'a1' });   /* تحصيل جزئي */
  var r = A.agingFor(db, 'c1', {});
  eq(r.total, 10000, 'المتبقي بعد التحصيل');
  eq(r.items[0].paid, 5000, 'المسدد');
  eq(A.availableCash(db, {}).available, GM.kpis(db).cash + GM.kpis(db).bank - 20000, 'الكاش المتاح بعد التوريد');
});

/* ---------- النتيجة ---------- */
lines.forEach(function (l) { console.log(l); });
console.log('\n' + passed + ' نجح، ' + failed + ' فشل — من إجمالي ' + (passed + failed) + ' اختبار');
if (failed) process.exit(1);
