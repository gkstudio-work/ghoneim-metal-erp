/* GHONEIM METAL — كل مليم في الخزنة ليه مصدر.
   الاختبار بياخد moveSource من app.js نفسه (مش نسخة) ويتأكد إن كل نوع حركة
   بيقول جاي منين، وإن الحركة اللي ملهاش مصدر بتتعلّم «بدون مصدر» من غير اختراع.
   التشغيل: node tests/movesource.test.js */
var fs = require('fs');
var path = require('path');

var APP = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'app.js');
var SRC = fs.readFileSync(APP, 'utf8');

function blockFrom(src, marker) {
  var i = src.indexOf(marker);
  if (i < 0) throw new Error('مش لاقي «' + marker + '» في app.js');
  var j = src.indexOf('{', i);
  var depth = 0, state = 0;
  for (var k = j; k < src.length; k++) {
    var c = src[k], n = src[k + 1];
    if (state === 0) {
      if (c === "'") state = 1;
      else if (c === '"') state = 2;
      else if (c === '`') state = 3;
      else if (c === '/' && n === '/') { state = 4; k++; }
      else if (c === '/' && n === '*') { state = 5; k++; }
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return src.slice(i, k + 1); }
    } else if (state === 1) { if (c === '\\') k++; else if (c === "'") state = 0; }
    else if (state === 2) { if (c === '\\') k++; else if (c === '"') state = 0; }
    else if (state === 3) { if (c === '\\') k++; else if (c === '`') state = 0; }
    else if (state === 4) { if (c === '\n') state = 0; }
    else if (state === 5) { if (c === '*' && n === '/') { state = 0; k++; } }
  }
  throw new Error('قوس البلوك مش مقفول بعد «' + marker + '»');
}

var SRC_MOVE = blockFrom(SRC, 'function moveSource(d) {');

var pass = 0, fail = 0;
function ok(c, name, extra) { if (c) pass++; else { fail++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); } }
function eq(a, b, name) { ok(String(a) === String(b), name, JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }

/* ---------- بيئة مصغّرة بنفس أسماء اللي moveSource بينده عليها ---------- */
var KIND = { receipt: { label: 'تحصيل' }, payment: { label: 'دفعة مورد' }, expense: { label: 'مصروف' },
  income: { label: 'إيراد' }, acctransfer: { label: 'تحويل بين الحسابات' }, opening: { label: 'رصيد افتتاحي' }, invoice: { label: 'فاتورة' } };
var PARTNERS = { p1: { id: 'p1', name: 'عميل النور', phone: '01000000000' }, s1: { id: 's1', name: 'مورد الحديد', phone: '' } };
var ACCS = { a1: { id: 'a1', name: 'الخزنة' }, a2: { id: 'a2', name: 'بنك مصر' } };
var db = { docs: [] };

function makeSource(doc) {
  var fn = new Function('KIND', 'db', 'partner', 'acc', 'GM', 'dmy',
    SRC_MOVE + '\nreturn moveSource;');
  return fn(KIND, db,
    function (id) { return PARTNERS[id] || null; },
    function (id) { return ACCS[id] || null; },
    { expCatName: function (db2, d) { return d.catName || 'بدون قسم'; }, money: function (n) { return String(n) + ' ج.م'; }, fmt: function (n) { return String(n); } },
    function (s) { return String(s); })(doc);
}
function has(s, label) { return s.lines.some(function (l) { return l[0] === label; }); }
function val(s, label) { var l = s.lines.filter(function (x) { return x[0] === label; })[0]; return l ? String(l[1]) : null; }

console.log('— مصدر كل حركة خزنة —');

/* ١ — تحصيل من عميل: العميل والمرجع ونوع الحركة */
(function () {
  var s = makeSource({ id: 'd1', kind: 'receipt', no: 'RC-1', date: '2026-12-01', partnerId: 'p1', ref: 'INV-7', advance: '', lines: [{ qty: 1, price: 500 }], pay: [{ accountId: 'a1', amount: 500 }] });
  ok(s.ok, 'التحصيل ليه مصدر');
  eq(s.type, 'تحصيل', 'النوع');
  eq(s.who, 'عميل النور', 'مين دفع');
  eq(val(s, 'العميل'), 'عميل النور — 01000000000', 'العميل وتليفونه');
  eq(val(s, 'مرجع'), 'INV-7', 'المرجع');
  eq(val(s, 'نوع الحركة'), 'تحصيل على المديونية', 'نوع الحركة');
})();

/* ٢ — دفعة مقدمة بتتفرّق عن التحصيل العادي */
(function () {
  var s = makeSource({ kind: 'receipt', partnerId: 'p1', advance: '1', pay: [{ accountId: 'a1', amount: 100 }] });
  eq(val(s, 'نوع الحركة'), 'دفعة مقدمة', 'دفعة مقدمة');
})();

/* ٣ — دفع لمورد */
(function () {
  var s = makeSource({ kind: 'payment', partnerId: 's1', ref: 'PO-3', pay: [{ accountId: 'a1', amount: -700 }] });
  eq(s.type, 'دفعة مورد', 'النوع');
  eq(val(s, 'المورد'), 'مورد الحديد', 'المورد');
  eq(val(s, 'مرجع'), 'PO-3', 'المرجع');
})();

/* ٤ — مصروف: القسم والبيان */
(function () {
  var s = makeSource({ kind: 'expense', note: 'بنزين العربية', cat: 'ec1', catName: 'مصاريف نقل', pay: [{ accountId: 'a1', amount: -200 }] });
  eq(s.type, 'مصروف', 'النوع');
  eq(val(s, 'القسم'), 'مصاريف نقل', 'القسم');
  eq(val(s, 'البيان'), 'بنزين العربية', 'البيان');
})();

/* ٥ — حصة شريك: الشريك والصفقة والربح والنسبة */
(function () {
  var s = makeSource({ kind: 'income', ref: 'PARTNER-SHARE', src: { partnerName: 'عمرو السيد', dealNo: 'PD-9', dealDate: '2026-12-03', base: 25000, pct: 25, basis: 'ربح الصفقة' }, lines: [{ qty: 1, price: 6250 }], pay: [{ accountId: 'a1', amount: 6250 }] });
  eq(s.type, 'حصة شريك', 'النوع');
  eq(s.who, 'عمرو السيد', 'الشريك');
  eq(val(s, 'الشريك'), 'عمرو السيد', 'اسم الشريك');
  eq(val(s, 'رقم الصفقة'), 'PD-9', 'رقم الصفقة');
  eq(val(s, 'تاريخ الصفقة'), '2026-12-03', 'تاريخ الصفقة');
  eq(val(s, 'الربح الأساسي'), '25000 ج.م', 'الربح الأساسي');
  eq(val(s, 'النسبة'), '25% من ربح الصفقة', 'النسبة');
})();

/* ٦ — تحويل بين الحسابات */
(function () {
  var s = makeSource({ kind: 'acctransfer', pay: [{ accountId: 'a1', amount: -1000 }, { accountId: 'a2', amount: 1000 }] });
  eq(s.type, 'تحويل بين الحسابات', 'النوع');
  eq(val(s, 'من حساب'), 'الخزنة', 'من');
  eq(val(s, 'إلى حساب'), 'بنك مصر', 'إلى');
})();

/* ٧ — رصيد افتتاحي */
(function () {
  var s = makeSource({ kind: 'opening', pay: [{ accountId: 'a1', amount: 60000 }] });
  eq(s.type, 'رصيد افتتاحي', 'النوع');
  eq(val(s, 'الحساب'), 'الخزنة', 'الحساب');
})();

/* ٨ — حركة قديمة من غير أي مصدر: تتعلّم «بدون مصدر» ومفيش اختراع */
(function () {
  var s = makeSource({ kind: 'income', no: 'IN-OLD', pay: [{ accountId: 'a1', amount: 3000 }] });
  ok(!s.ok, 'الحركة القديمة معندهاش مصدر');
  eq(s.who, 'بدون مصدر', 'بيتعلّم بدون مصدر');
  eq(s.lines.length, 0, 'مفيش سطور مصدر مخترعة');
})();

/* ٩ — فاتورة مدفوعة كاش: المصدر هو الفاتورة والعميل */
(function () {
  var s = makeSource({ kind: 'invoice', no: 'INV-9', partnerId: 'p1', pay: [{ accountId: 'a1', amount: 900 }] });
  ok(s.ok, 'الفاتورة ليها مصدر');
  eq(val(s, 'الطرف'), 'عميل النور', 'الطرف');
})();

/* ١٠ — إيراد حصة شريك قديم (من rel9 وقبله): عنده بيان بس من غير src — يتعلّم «بدون مصدر» ومفيش مصدر مخترع */
(function () {
  var s = makeSource({ kind: 'income', no: 'IN-OLD9', source: 'partner', ref: 'PARTNER-SHARE',
    note: 'حصة غنيم ميتل من صفقة الشريك — عمرو السيد', pay: [{ accountId: 'a1', amount: 5000 }] });
  ok(!s.ok, 'حصة شريك قديمة من غير src مش مصدر');
  eq(s.who, 'بدون مصدر', 'بيتعلّم بدون مصدر');
  eq(val(s, 'الشريك'), null, 'مفيش شريك مخترع');
  eq(val(s, 'النسبة'), null, 'مفيش نسبة مخترعة');
})();

/* ١١ — حصة شريك جديدة فيها src: المصدر كامل زي ما هو */
(function () {
  var s = makeSource({ kind: 'income', no: 'IN-1', ref: 'PARTNER-SHARE',
    src: { partnerName: 'عمرو السيد', dealNo: 'PD-77', dealDate: '2026-12-08', base: 29165.5, pct: 25, basis: 'ربح الصفقة' },
    pay: [{ accountId: 'a1', amount: 7291.38 }] });
  ok(s.ok, 'الحصة الجديدة ليها مصدر');
  eq(s.who, 'عمرو السيد', 'اسم الشريك');
  eq(val(s, 'رقم الصفقة'), 'PD-77', 'رقم الصفقة');
  eq(val(s, 'النسبة'), '25% من ربح الصفقة', 'النسبة والأساس');
})();

console.log('\nالنتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
if (fail) process.exit(1);
