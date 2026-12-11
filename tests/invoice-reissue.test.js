/* عكس فاتورة مبيع وبعدين إعادة إصدارها من نفس أمر البيع.
   الباج اللي الملف ده بيحرسه: العكس كان بيرجّع كمية أمر البيع («مفوتر») بس
   ماكانش بيرجّع شرائح التسليم اللي الفاتورة استهلكتها، فأي إعادة إصدار كانت
   بتطلع بتكلفة صفر — يعني ربح وهمي أكبر من الحقيقي.

   التشغيل:  node tests/invoice-reissue.test.js
             node tests/invoice-reissue.test.js ../index.html   (بيستخرج بلوك GM من الـbundle)
             node tests/invoice-reissue.test.js /path/old-logic.js  (أي نسخة تانية للمقارنة) */
'use strict';
var fs = require('fs'), path = require('path');
var TARGET = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'logic.js');

function loadGM(file) {
  var raw = fs.readFileSync(file, 'utf8'), src = raw;
  if (/<script/i.test(raw)) {
    var re = /<script[^>]*>([\s\S]*?)<\/script>/g, m = null, hit = null;
    while ((m = re.exec(raw))) { if (m[1].indexOf('var GM = (function') >= 0) { hit = m[1]; break; } }
    if (!hit) throw new Error('مفيش بلوك GM جوه ' + file);
    src = hit;
  }
  var mod = { exports: {} };
  var fn = new Function('module', 'exports', 'window', 'document', 'self', 'localStorage', 'navigator',
    src + '\n;return (typeof GM !== "undefined") ? GM : module.exports;');
  var g = fn(mod, mod.exports, {}, {}, {},
    { getItem: function () { return null; }, setItem: function () { }, removeItem: function () { } }, {});
  if (!g || typeof g.emptyDB !== 'function') throw new Error('مشفتش GM في ' + file);
  return g;
}

var GM = loadGM(TARGET);
var pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) pass++;
  else { fail++; console.log('FAIL ' + label + (extra === undefined ? '' : '  ' + JSON.stringify(extra))); }
}
function eq(actual, expected, label) {
  var a = Number(actual), b = Number(expected);
  ok(isFinite(a) && Math.abs(a - b) < 1e-6, label, { got: actual, want: expected });
}

/* ---------- شركة اختبار ---------- */
function newDB() {
  var d = GM.emptyDB('2026-12-01');
  d.meta.startDate = '2026-12-01';
  d.settings = { defaultPayMode: 'credit', autoAccount: 'a1' };
  d.accounts = [{ id: 'a1', name: 'الخزنة', kind: 'cash', opening: 0 }];
  d.whs = [{ id: 'w1', name: 'المخزن الرئيسي' }];
  d.partners = [{ id: 'c1', name: 'عميل 1', kind: 'customer' }, { id: 's1', name: 'مورد 1', kind: 'supplier' }];
  d.items = [{ id: 'i1', code: 'A1', name: 'حامل جانبي', unit: 'قطعة', buy: 60, price: 100, min: 0, cost: 60, cat: 'product', types: [], units: [], costRows: [] }];
  return d;
}
function buy(db, qty, price) {
  var po = GM.createPO(db, { partnerId: 's1', date: '2026-12-01', payMode: 'credit', lines: [{ itemId: 'i1', qty: qty, price: price, factor: 1 }] });
  var grn = GM.receivePO(db, po.id, null);
  if (grn.error) throw new Error('الشراء فشل: ' + grn.error);
  grn.date = '2026-12-01';
  return grn;
}
function sell(db, qty, price) {
  return GM.createSO(db, { partnerId: 'c1', date: '2026-12-01', payMode: 'credit', lines: [{ itemId: 'i1', qty: qty, price: price, factor: 1 }] });
}
function deliver(db, so, qtys) {
  var r = GM.deliverSO(db, so.id, qtys || null);
  if (r.error) throw new Error('التسليم فشل: ' + r.error);
  return r.ok;
}
function invoice(db, so, qtys) {
  var r = GM.invoiceSO(db, so.id, qtys || null);
  if (r.error) throw new Error('الفاتورة فشلت: ' + r.error);
  return r.ok;
}
function invCost(inv) { return (inv.lines || []).reduce(function (s, l) { return s + (Number(l.qty) || 0) * (Number(l.cost) || 0); }, 0); }
function invRev(inv) { return (inv.lines || []).reduce(function (s, l) { return s + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0); }
function sliceSum(soLine) {
  var dv = soLine.delivs || [];
  return {
    remaining: dv.reduce(function (s, x) { return s + (Number(x.qty) || 0); }, 0),
    invoiced: dv.reduce(function (s, x) { return s + (Number(x.invoiced) || 0); }, 0),
    delivered: Number(soLine.delivered) || 0,
    invoicedLine: Number(soLine.invoiced) || 0
  };
}

console.log('— عكس فاتورة وإعادة إصدارها —');

/* 1) الحالة اللي بلّغ عنها المحاسب: فاتورة 10 × 100 بتكلفة 60 → ربح 400 */
(function () {
  var db = newDB();
  buy(db, 10, 60);
  var so = sell(db, 10, 100);
  deliver(db, so);
  var inv1 = invoice(db, so);
  eq(invCost(inv1), 600, 'تكلفة الفاتورة الأصلية');
  eq(invRev(inv1) - invCost(inv1), 400, 'ربح الفاتورة الأصلية');

  var rv = GM.reverseDoc(db, inv1.id, 'اختبار');
  ok(!rv.error, 'عكس الفاتورة نجح', rv);
  var s1 = sliceSum(so.lines[0]);
  eq(s1.invoicedLine, 0, 'أمر البيع رجع «مش مفوتر» بعد العكس');
  eq(s1.invoiced, 0, 'شرائح التسليم رجعت من المفوتر بعد العكس');
  eq(s1.remaining + s1.invoiced, s1.delivered, 'مجموع الشرائح = المسلَّم بعد العكس');

  var inv2 = invoice(db, so);
  eq(invCost(inv2), 600, 'تكلفة الفاتورة بعد إعادة الإصدار (كانت صفر قبل الإصلاح)');
  eq(invRev(inv2) - invCost(inv2), 400, 'ربح الفاتورة بعد إعادة الإصدار (كان 1000 قبل الإصلاح)');
  eq(GM.profitFor(db).profit, 400, 'ربح الدفتر كله بعد إعادة الإصدار');
  var s2 = sliceSum(so.lines[0]);
  eq(s2.remaining, 0, 'مفيش شرائح فاضلة بعد الفاتورة التانية');
  eq(s2.invoiced, 10, 'كل الشرائح اتفوترت تاني');
})();

/* 2) فاتورة جزئية: فوتر 4 من 10، عكس، أعد الإصدار 4، وبعدين فوتر الباقي 6 */
(function () {
  var db = newDB();
  buy(db, 10, 60);
  var so = sell(db, 10, 100);
  deliver(db, so);
  var inv1 = invoice(db, so, { });
  eq(invCost(inv1), 600, 'الفاتورة الكاملة الأولى');

  var db2 = newDB();
  buy(db2, 10, 60);
  var so2 = sell(db2, 10, 100);
  deliver(db2, so2);
  var lineId = so2.lines[0].id;
  var partial = {}; partial[lineId] = 4;
  var p1 = invoice(db2, so2, partial);
  eq(invCost(p1), 240, 'تكلفة الفاتورة الجزئية (4 × 60)');
  GM.reverseDoc(db2, p1.id, 'اختبار');
  var p2 = invoice(db2, so2, partial);
  eq(invCost(p2), 240, 'تكلفة الفاتورة الجزئية بعد إعادة الإصدار');
  eq(invRev(p2) - invCost(p2), 160, 'ربح الفاتورة الجزئية بعد إعادة الإصدار');
  var rest = invoice(db2, so2);
  eq(invCost(rest), 360, 'تكلفة الباقي (6 × 60)');
  var s = sliceSum(so2.lines[0]);
  eq(s.remaining, 0, 'مفيش شرائح فاضلة بعد فوترة الباقي');
  eq(s.invoiced, 10, 'إجمالي المفوتر في الشرائح = 10');
  eq(GM.profitFor(db2).profit, 400, 'ربح الدفتر كله بعد الفاتورتين');
})();

/* 3) فاتورة قديمة (اتعملت قبل الإصلاح ومعندهاش took): العكس لازم يرجّع الشرائح برضه */
(function () {
  var db = newDB();
  buy(db, 10, 60);
  var so = sell(db, 10, 100);
  deliver(db, so);
  var inv1 = invoice(db, so);
  /* محاكاة فاتورة قديمة: نشيل took من سطورها زي ما كانت بتتخزن قبل الإصلاح */
  inv1.lines.forEach(function (l) { delete l.took; });
  GM.reverseDoc(db, inv1.id, 'اختبار');
  var inv2 = invoice(db, so);
  eq(invCost(inv2), 600, 'تكلفة إعادة الإصدار لفاتورة قديمة من غير took');
  eq(invRev(inv2) - invCost(inv2), 400, 'ربح إعادة الإصدار لفاتورة قديمة');
})();

/* 4) عكس الفاتورة مابيغيّرش المخزون ولا التكلفة الحقيقية */
(function () {
  var db = newDB();
  buy(db, 10, 60);
  var so = sell(db, 10, 100);
  deliver(db, so);
  var before = db.moves.length;
  var inv1 = invoice(db, so);
  eq(db.moves.length, before, 'الفاتورة نفسها مابتعملش حركة مخزون');
  GM.reverseDoc(db, inv1.id, 'اختبار');
  eq(db.moves.length, before, 'عكس الفاتورة مابيعملش حركة مخزون');
  eq(GM.physical(db, 'i1', 'w1'), 0, 'البضاعة اتسلمت خلاص — الرصيد صفر');
})();

console.log('\nالنتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
if (fail) process.exit(1);
