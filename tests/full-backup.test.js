/* GHONEIM METAL — «نسخة كاملة»: ملف واحد بيرجّع كل حاجة زي ما كانت
   الاختبار بيبني دفتر فيه شغل حقيقي (شراء واستلام، بيع وتسليم وفاتورة، تحصيل،
   مصروف، تحويل مخزن، تالف، أمر تشغيل بخامات، جرد، شيك، نقل بين شركتين)،
   بياخد منه النسخة الكاملة، بيرجّعها في دفتر فاضي، وبعدين بيقارن كل رقم
   وكل مستند — لازم يطلعوا مطابقين بالحرف.
   كمان: التصدير مابيغيّرش الدفتر، والملف المعدّل بيترفض.
   تشغيل: node tests/full-backup.test.js */
var GM = require('../logic.js');
var BACKUP = require('../backup.js');

var pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}
function ok(c, what) { if (!c) throw new Error(what || 'المتوقع صح'); }
function eq(a, b, what) { if (Math.abs(Number(a) - Number(b)) > 1e-6) throw new Error((what || 'مش متساوي') + ': ' + a + ' ≠ ' + b); }
function eqJson(a, b, what) {
  var x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) {
    var i = 0; while (i < x.length && x[i] === y[i]) i++;
    throw new Error((what || 'مش متطابق') + ' — أول فرق عند ' + i + ': ' + x.slice(Math.max(0, i - 60), i + 60) + ' ≠ ' + y.slice(Math.max(0, i - 60), i + 60));
  }
}

/* دفتر شركة فيها كل أنواع الشغل */
function richBook() {
  var db = GM.emptyDB('2026-12-01');
  db.meta.startDate = '2026-12-01';
  db.meta.company = 'GHONEIM METAL';
  db.settings = { defaultPayMode: 'credit', autoAccount: 'a1', invPrefix: 'INV', invStart: 1, taxRate: 14 };
  db.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 5000 },
                 { id: 'a2', name: 'البنك', kind: 'bank', opening: 20000 }];
  db.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }, { id: 'w2', name: 'فرع' }];
  db.items = [
    { id: 'i1', code: 'R1', name: 'حديد خام', unit: 'كجم', cat: 'product', buy: 60, price: 0, cost: 0, min: 20, types: [], units: [] },
    { id: 'i2', code: 'F1', name: 'حامل أواني', unit: 'قطعة', cat: 'product', buy: 0, price: 150, cost: 0, min: 5, types: [], units: [] }
  ];
  db.partners = [{ id: 's1', kind: 'supplier', name: 'مورد الحديد' }, { id: 'c1', kind: 'customer', name: 'عميل الجملة' }];
  db.users = [{ id: 'u1', name: 'الكابتن', user: 'captain', role: 'admin', owner: true, co: {} },
              { id: 'u2', name: 'محاسب', user: 'acc', role: 'accountant', co: {} }];
  db.expCats = [{ id: 'e1', name: 'نقل' }, { id: 'e2', name: 'كهرباء' }];

  var po = GM.createPO(db, { partnerId: 's1', date: '2026-12-01', payMode: 'credit', lines: [{ itemId: 'i1', qty: 200, price: 60 }] });
  GM.receivePO(db, po.id, null);
  var po2 = GM.createPO(db, { partnerId: 's1', date: '2026-12-02', payMode: 'cash', lines: [{ itemId: 'i1', qty: 100, price: 62 }] });
  GM.receivePO(db, po2.id, null);
  var so = GM.createSO(db, { partnerId: 'c1', date: '2026-12-03', payMode: 'credit', lines: [{ itemId: 'i2', qty: 20, price: 150 }] });
  var pr = GM.createPR(db, { itemId: 'i2', qty: 20, date: '2026-12-03', materials: 0,
    mats: [{ itemId: 'i1', qty: 40 }], stages: [{ name: 'تشطيب', pieces: 20, rate: 25 }] });
  GM.finishPR(db, pr.id);
  GM.deliverSO(db, so.id, null);
  GM.invoiceSO(db, so.id, { payMode: 'credit' });
  GM.addReceipt(db, { partnerId: 'c1', date: '2026-12-05', amount: 1000, accountId: 'a1' });
  GM.addPayment(db, { partnerId: 's1', date: '2026-12-06', amount: 2000, accountId: 'a2' });
  GM.addExpense(db, { catId: 'e1', date: '2026-12-07', amount: 350, accountId: 'a1', note: 'نقل حديد' });
  GM.createTransfer(db, { fromWh: 'w1', toWh: 'w2', date: '2026-12-08', lines: [{ itemId: 'i1', qty: 30 }] });
  GM.createDamage(db, { whId: 'w1', date: '2026-12-09', lines: [{ itemId: 'i1', qty: 5 }] });
  GM.createStocktake(db, { whId: 'w2', date: '2026-12-10', lines: [{ itemId: 'i1', counted: 28 }] });
  var other = GM.emptyDB('2026-12-01');
  other.items = []; other.docs = []; other.moves = [];
  GM.crossTransfer(db, other, { itemId: 'i1', qty: 10, date: '2026-12-11', fromId: 'A', toId: 'B' });
  db.cheques = [{ id: 'ch1', kind: 'in', partnerId: 'c1', amount: 700, dueDate: '2026-12-20', status: 'open', no: '12345' }];
  db.stages = [{ id: 'st1', name: 'تشطيب', rate: 25 }];
  db.assets = [{ id: 'as1', name: 'ماكينة لحام', cost: 15000, date: '2026-12-01' }];
  return db;
}

var book = richBook();

test('الدفتر فيه شغل حقيقي (الاختبار مش فاضي)', function () {
  ok(book.docs.length >= 10, 'المستندات قليلة: ' + book.docs.length);
  ok(book.moves.length >= 10, 'الحركات قليلة: ' + book.moves.length);
  ok(GM.stockValue(book) > 0, 'قيمة المخزون صفر');
});

var before = JSON.stringify(book);
var ex = BACKUP.exportBook(book, { label: 'نسخة كاملة', company: { id: 'c1', name: 'GHONEIM METAL', kind: 'metal' } });

test('النسخة بتطلع كملف JSON واحد سليم', function () {
  ok(!ex.error, 'التصدير فشل: ' + ex.error);
  ok(typeof ex.json === 'string' && ex.json.length > 1000, 'الملف صغير أو مش نص');
  var parsed = JSON.parse(ex.json);
  eqJson(parsed.format, 'GM_BACKUP', 'علامة الملف');
  eqJson(parsed.company.name, 'GHONEIM METAL', 'اسم الشركة جوه الملف');
  ok(/^[0-9a-f]{64}$/.test(parsed.hash), 'الملف مالهاش بصمة');
});

test('التصدير مابيغيّرش الدفتر ولا مليم', function () {
  eqJson(JSON.parse(JSON.stringify(book)), JSON.parse(before), 'الدفتر اتغير وقت التصدير');
});

test('الملف فيه كل الأقسام اللي البرنامج بيخزنها', function () {
  var p = JSON.parse(ex.json).payload;
  ['docs', 'items', 'partners', 'accounts', 'moves', 'whs', 'users', 'expCats', 'cheques', 'stages', 'assets', 'settings', 'roles', 'seq', 'meta'].forEach(function (k) {
    ok(p[k] !== undefined, 'القسم «' + k + '» ناقص من الملف');
  });
  eqJson(p.seq, book.seq, 'عدادات الترقيم');
});

/* استرجاع في دفتر فاضي */
var empty = GM.emptyDB('2026-01-01');
empty.items = []; empty.partners = []; empty.docs = []; empty.moves = []; empty.accounts = [];
var res = BACKUP.restoreBook(empty, ex.json, { by: 'اختبار' });

test('الاسترجاع نجح في دفتر فاضي', function () {
  ok(!res.error, 'الاسترجاع فشل: ' + res.error);
  ok(res.book, 'مفيش دفتر راجع');
});

test('كل مستند رجع بنفس الأرقام بالحرف', function () {
  eqJson(res.book.docs, book.docs, 'المستندات');
  eq(res.book.docs.length, book.docs.length, 'عدد المستندات');
});

test('كل صنف وطرف وحساب ومخزن رجع زي ما كان', function () {
  eqJson(res.book.items, book.items, 'الأصناف');
  eqJson(res.book.partners, book.partners, 'الأطراف');
  eqJson(res.book.accounts, book.accounts, 'الحسابات');
  eqJson(res.book.whs, book.whs, 'المخازن');
  eqJson(res.book.users, book.users, 'المستخدمين');
  eqJson(res.book.cheques, book.cheques, 'الشيكات');
  eqJson(res.book.stages, book.stages, 'المراحل');
  eqJson(res.book.assets, book.assets, 'الأصول');
  eqJson(res.book.settings, book.settings, 'الإعدادات');
  eqJson(res.book.meta, book.meta, 'بيانات الشركة');
});

test('كل حركة مخزون رجعت زي ما كانت', function () {
  eqJson(res.book.moves, book.moves, 'حركات المخزون');
});

test('كل رقم في البرنامج بيطلع نفسه بعد الاسترجاع', function () {
  eq(GM.stockValue(res.book), GM.stockValue(book), 'قيمة المخزون');
  eq(GM.physical(res.book, 'i1'), GM.physical(book, 'i1'), 'رصيد الحديد');
  eq(GM.physical(res.book, 'i2'), GM.physical(book, 'i2'), 'رصيد حامل الأواني');
  eq(GM.physical(res.book, 'i1', 'w2'), GM.physical(book, 'i1', 'w2'), 'رصيد الفرع');
  eq(GM.accountBalance(res.book, 'a1'), GM.accountBalance(book, 'a1'), 'الخزنة');
  eq(GM.accountBalance(res.book, 'a2'), GM.accountBalance(book, 'a2'), 'البنك');
  eq(GM.partnerBalance(res.book, 'c1'), GM.partnerBalance(book, 'c1'), 'رصيد العميل');
  eq(GM.partnerBalance(res.book, 's1'), GM.partnerBalance(book, 's1'), 'رصيد المورد');
  var k1 = GM.kpis(book, '2026-12-01', '9999-12-31'), k2 = GM.kpis(res.book, '2026-12-01', '9999-12-31');
  ['sales', 'collections', 'expenses', 'custDue', 'suppDue', 'cash', 'bank', 'stock'].forEach(function (k) {
    eq(k2[k], k1[k], 'مؤشر ' + k);
  });
});

test('المدقّق بيطلع نفس الفروق (ولا فرق) قبل وبعد', function () {
  var A = require('../audit.js');
  var r1 = A.run(book, { np: [] }), r2 = A.run(res.book, { np: [] });
  eq((r2.failed || 0), (r1.failed || 0), 'فروق المدقق بعد الاسترجاع');
});

test('ملف اتعدّل فيه رقم بيترفض', function () {
  var tampered = JSON.parse(ex.json);
  tampered.payload.items[0].buy = 999;
  var bad = BACKUP.restoreBook(GM.emptyDB('2026-01-01'), JSON.stringify(tampered), {});
  ok(!!bad.error, 'النسخة المعدّلة اتقبلت');
});

test('ملف مش من البرنامج بيترفض', function () {
  var bad2 = BACKUP.restoreBook(GM.emptyDB('2026-01-01'), JSON.stringify({ hello: 'world' }), {});
  ok(!!bad2.error, 'ملف غريب اتقبل');
});

console.log('  النتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
