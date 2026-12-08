/* GHONEIM METAL — حاسبة الشريك السريع: أرقام الكابتن المرجعية.
   الكابتن كتبها بنفسه: شراء/تكليف ٨، مكسب ٢، بيع ١٠، رأس مال ١٠٠,٠٠٠ →
   ١٢,٥٠٠ وحدة، إجمالي بيع ١٢٥,٠٠٠، مكسب ٢٥,٠٠٠، ١٢,٥٠٠ لكل واحد (الشركة ٠).
   التشغيل: node tests/partnercalc.test.js */
var GM = require('../logic.js');
var pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) pass++; else { fail++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); } }
function eq(a, b, name) { ok(Number(a) === Number(b), name, JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, name) { ok(Math.abs(Number(a) - Number(b)) <= 0.005, name, a + ' ≠ ' + b); }

function db0() { return GM.emptyDB('2026-12-01'); }
/* نفس مدخلات الشاشة: الصنف/الشراء، المكسب بالجنيه، رأس المال */
function calc(o) {
  o = o || {};
  var buy = o.buy == null ? 8 : o.buy;
  var per = o.profitPer == null ? 2 : o.profitPer;
  var allIn = o.allInPer || 0;
  var sell = buy + allIn + per;      /* اللي الشاشة بتعمله: سعر البيع = شراء + تكليف + مكسب */
  return GM.partnerSplit(db0(), {
    capital: o.capital == null ? 100000 : o.capital,
    buyPer: buy, allInPer: allIn, sellPer: o.sell == null ? sell : o.sell,
    sharePct: o.sharePct == null ? 50 : o.sharePct,
    captainPct: o.captainPct == null ? 50 : o.captainPct,
    companyPct: o.companyPct == null ? 0 : o.companyPct,
    lossPct: o.lossPct == null ? 0 : o.lossPct
  });
}

console.log('— حاسبة الشريك السريع —');

/* 1 — أرقام الكابتن بالحرف */
(function () {
  var r = calc();
  eq(r.deal.units, 12500, 'عدد الوحدات');
  eq(r.deal.revenue, 125000, 'إجمالي البيع');
  eq(r.deal.gross, 25000, 'المكسب');
  eq(r.partnerShare, 12500, 'نصيب الشريك');
  eq(r.captainShare, 12500, 'نصيبي أنا');
  eq(r.companyAmt, 0, 'نصيب الشركة');
  eq(r.partnerTake, 112500, 'اللي يرجع للشريك (رأس ماله + نصيبه)');
  near(r.deal.unitProfit, 2, 'مكسب الوحدة');
  near(r.deal.returnPct, 25, 'عائد الصفقة على رأس المال %');
  near(r.returnPct, 12.5, 'عائد الشريك على رأس ماله %');
})();

/* 2 — سعر البيع بيتطلع لوحده = شراء + مكسب */
(function () {
  eq(calc({ buy: 8, profitPer: 2 }).deal.sellPer, 10, 'شراء ٨ + مكسب ٢ = بيع ١٠');
  eq(calc({ buy: 8, profitPer: 0 }).deal.sellPer, 8, 'مكسب صفر → البيع = الشراء');
  eq(calc({ buy: 8, profitPer: 2, allInPer: 1 }).deal.sellPer, 11, 'مع تكليف إضافي ١');
})();

/* 3 — مكسب صفر: مفيش توزيع ومفيش شركة */
(function () {
  var r = calc({ profitPer: 0 });
  eq(r.deal.gross, 0, 'المكسب صفر');
  eq(r.partnerShare, 0, 'نصيب الشريك صفر');
  eq(r.captainShare, 0, 'نصيبي صفر');
  eq(r.companyAmt, 0, 'الشركة صفر');
})();

/* 4 — مكسب سالب: الشريك مابيتحمّلش خسارة، والخسارة كلها عليّ */
(function () {
  var r = calc({ profitPer: -2 });
  eq(r.deal.gross, -25000, 'الخسارة');
  eq(r.partnerShare, 0, 'الشريك ماخدش حاجة');
  eq(r.partnerLoss, 0, 'الشريك مابيتحمّلش خسارة');
  eq(r.captainShare, -25000, 'الخسارة كلها عليّ');
  eq(r.companyAmt, 0, 'الشركة مابتاخدش حاجة وقت الخسارة');
})();

/* 5 — رأس المال مش متقسم على الشراء بالظبط: الوحدات صحيح والبواقي بتظهر */
(function () {
  var r = calc({ capital: 100001 });
  eq(r.deal.units, 12500, 'الوحدات بعدد صحيح');
  near(r.deal.leftover, 1, 'الباقي من المبلغ');
})();

/* 6 — نصيب الشركة = الباقي بعد الشريك ونصيبي (٢٥٪ لو النسب ٥٠/٢٥) */
(function () {
  var r = calc({ sharePct: 50, captainPct: 25 });
  eq(r.partnerShare, 12500, 'نصيب الشريك');
  eq(r.captainShare, 6250, 'نصيبي أنا');
  eq(r.companyAmt, 6250, 'نصيب الشركة');
  eq(r.companyAmt + r.captainShare + r.partnerShare, r.deal.gross, 'المجموع = الربح');
})();

/* 7 — نسب فوق ١٠٠٪: نصيبي بيتقصّ ومفيش أرقام سالبة */
(function () {
  var r = calc({ sharePct: 80, captainPct: 80 });
  ok(r.partnerShare + r.captainShare <= r.deal.gross + 0.005, 'الشريك + أنا مش أكبر من الربح', r.partnerShare + '+' + r.captainShare + ' > ' + r.deal.gross);
  ok(r.captainShare >= 0, 'مفيش نصيب سالب', r.captainShare);
  eq(r.companyAmt, 0, 'الشركة صفر');
})();

/* 8 — ٥٠/٥٠ على أرقام مش مستديرة: التقريب مابيضيعش جنيه */
(function () {
  var r = calc({ capital: 100000, buy: 3, profitPer: 1 });   /* 33,333 وحدة، بيع ٤ */
  eq(r.deal.units, 33333, 'عدد الوحدات');
  eq(r.deal.revenue, 133332, 'إجمالي البيع');
  eq(r.deal.gross, 33333, 'المكسب');
  eq(r.partnerShare, 16666.5, 'نصيب الشريك');
  eq(r.captainShare, 16666.5, 'نصيبي أنا');
  eq(r.companyAmt, 0, 'الشركة صفر');
})();

console.log('\nالنتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل');
if (fail) process.exit(1);
