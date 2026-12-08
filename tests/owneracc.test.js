/* حسابي الشخصي (المالك): نصيبه من صفقة الشريك بيتسجل بره حسابات الشركة.
   Run: node tests/owneracc.test.js */
var GM = require('../logic.js');
var pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) pass++; else { fail++; console.log('FAIL ' + name + (extra ? '  ' + extra : '')); } }
function eq(a, b, name) { ok(a === b, name, JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); }
function near(a, b, name) { ok(Math.abs(Number(a) - Number(b)) <= 0.005, name, a + ' ≠ ' + b); }

/* نفس أرقام الكابتن: 200,000 / شراء 6 / بيع 7.75 / 50-25-25 */
function pcArgs(o) {
  var base = { capital: 200000, buyPer: 6, allInPer: 0, sellPer: 7.75, capitalCoversLabour: false,
    sharePct: 50, lossPct: 0, captainPct: 25, companyPct: 25 };
  Object.keys(o || {}).forEach(function (k) { base[k] = o[k]; });
  return base;
}
function db0() { var db = GM.emptyDB('2026-12-01'); db.settings = db.settings || {}; return db; }

console.log('— حسابي الشخصي —');

/* 1 — النصيب الشخصي = ربح الصفقة × نسبة غنيم الشخصي */
(function () {
  var db = db0();
  var sh = GM.ownerShare(db, pcArgs());
  near(sh.profit, 58332.75, 'ربح الصفقة');
  near(sh.amount, 14583.19, 'نصيبي الشخصي');
  eq(sh.pct, 25, 'النسبة');
})();

/* 2 — التسجيل بيدخل حسابي الشخصي وبس: مفيش مستند، مفيش خزنة، مفيش حركة مخزون */
(function () {
  var db = db0();
  var accId = db.accounts[0].id;
  var a0 = GM.accountBalance(db, accId);
  var docs0 = db.docs.length, moves0 = (db.moves || []).length;
  var r = GM.recordOwnerShare(db, pcArgs());
  ok(!r.error, 'التسجيل نجح', r.error);
  near(r.ok.amount, 14583.19, 'المبلغ المسجل');
  near(r.ok.balanceAfter, 14583.19, 'الرصيد بعده');
  eq(db.docs.length, docs0, 'مفيش مستند اتضاف');
  eq((db.moves || []).length, moves0, 'مفيش حركة مخزون');
  near(GM.accountBalance(db, accId), a0, 'الخزنة مالمستهاش');
  near(GM.ownerBalances(GM.ownerAcc(db)).balance, 14583.19, 'رصيد حسابي الشخصي');
})();

/* 3 — مرة واحدة في اليوم */
(function () {
  var db = db0();
  ok(!GM.recordOwnerShare(db, pcArgs()).error, 'الأول نجح');
  var second = GM.recordOwnerShare(db, pcArgs());
  ok(!!second.error && second.error.indexOf('مسجل النهارده') >= 0, 'التاني اترفض', second.error);
  eq(GM.ownerAcc(db).entries.length, 1, 'مفيش حركة زيادة');
})();

/* 4 — العكس: بيرجع الرصيد صفر والحركة الأصلية بتفضل في الكشف */
(function () {
  var db = db0();
  var r = GM.recordOwnerShare(db, pcArgs());
  var rev = GM.reverseOwnerEntry(db, r.ok.id, 'غلط');
  ok(!rev.error, 'العكس نجح', rev.error);
  near(GM.ownerBalances(GM.ownerAcc(db)).balance, 0, 'الرصيد رجع صفر');
  eq(GM.ownerAcc(db).entries.length, 2, 'الحركة والعكس في الكشف');
  eq(GM.ownerAcc(db).entries[0].reversed, true, 'الأصلية معكوسة');
  ok(!!GM.reverseOwnerEntry(db, r.ok.id).error, 'مينفعش تتعكس مرتين');
})();

/* 5 — بعد العكس ينفع يسجل تاني في نفس اليوم */
(function () {
  var db = db0();
  var r = GM.recordOwnerShare(db, pcArgs());
  GM.reverseOwnerEntry(db, r.ok.id, 'غلط');
  var again = GM.recordOwnerShare(db, pcArgs());
  ok(!again.error, 'التسجيل التاني بعد العكس نجح', again.error);
  near(GM.ownerBalances(GM.ownerAcc(db)).balance, 14583.19, 'الرصيد');
})();

/* 6 — الصفقة الخسرانة: مفيش نصيب شخصي */
(function () {
  var db = db0();
  var r = GM.recordOwnerShare(db, pcArgs({ sellPer: 5 }));
  ok(!!r.error, 'الخسارة اترفضت', r.error);
  eq(GM.ownerAcc(db).entries.length, 0, 'مفيش حركة');
})();

/* 7 — نسبة مكتوبة بإيدك بتغيّر المبلغ */
(function () {
  var db = db0();
  var sh = GM.ownerShare(db, pcArgs({ captainPct: 10 }));
  near(sh.amount, 5833.28, 'نصيب 10%');
})();

/* 8 — حسابي الشخصي مابيسجلش إيراد شركة ولا بيفتح حساب جديد */
(function () {
  var db = db0();
  var accs0 = db.accounts.length;
  GM.recordOwnerShare(db, pcArgs());
  ok(!(db.docs || []).some(function (d) { return d.ref === 'PARTNER-SHARE'; }), 'مفيش إيراد شركة اتسجل');
  eq(db.accounts.length, accs0, 'مفيش حساب جديد');
})();

/* 9 — الحركة بتتحفظ في الدفتر نفسه (النسخة الاحتياطية بتاخد الدفتر كله) */
(function () {
  var db = db0();
  GM.recordOwnerShare(db, pcArgs());
  var copy = JSON.parse(JSON.stringify(db));
  near(GM.ownerBalances(GM.ownerAcc(copy)).balance, 14583.19, 'الرصيد بعد النسخة');
})();

console.log((fail ? 'FAILED' : 'OK') + ' — ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
